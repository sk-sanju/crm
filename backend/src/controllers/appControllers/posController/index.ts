const mongoose = require('@/db/pgOrm');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { calculate } = require('@/helpers');
const { increaseBySettingKey } = require('@/middlewares/settings');

const ProductModel = mongoose.model('Product');
const ProductCategoryModel = mongoose.model('ProductCategory');
const InventoryStockModel = mongoose.model('InventoryStock');
const ClientModel = mongoose.model('Client');
const InvoiceModel = mongoose.model('Invoice');
const PaymentModel = mongoose.model('Payment');
const PaymentModeModel = mongoose.model('PaymentMode');
const TaxesModel = mongoose.model('Taxes');
const SettingModel = mongoose.model('Setting');
const POSOrderModel = mongoose.model('POSOrder');
const POSTableModel = mongoose.model('POSTable');
const POSShiftModel = mongoose.model('POSShift');
const POSLoyaltyModel = mongoose.model('POSLoyalty');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const round2 = (value: number): number => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function loadCrmPosDefaults() {
  const [defaultTax, currencySettings] = await Promise.all([
    TaxesModel.findOne({ removed: false, enabled: true, isDefault: true }).exec(),
    SettingModel.find({
      removed: false,
      settingKey: { $in: ['default_currency_code', 'money_format_settings'] },
    }).exec(),
  ]);

  let currency = 'INR';
  for (const setting of currencySettings || []) {
    if (setting.settingKey === 'default_currency_code' && typeof setting.settingValue === 'string') {
      const code = setting.settingValue.trim().toUpperCase();
      if (code && code !== 'NA' && code !== 'USD') currency = code;
    } else if (setting.settingKey === 'money_format_settings' && setting.settingValue && typeof setting.settingValue === 'object') {
      const mf = setting.settingValue as { default_currency_code?: string; currency_symbol?: string };
      const code = typeof mf.default_currency_code === 'string' ? mf.default_currency_code.trim().toUpperCase() : '';
      if (mf.currency_symbol === '₹' || code === 'INR') currency = 'INR';
      else if (code && code !== 'NA' && code !== 'USD') currency = code;
    }
  }

  return {
    taxRate: Number(defaultTax?.taxValue) || 0,
    taxName: defaultTax?.taxName || 'GST',
    currency,
  };
}

function resolveEffectiveTaxRate(pos: any, crmTaxRate: number): number {
  const configured = Number(pos?.config?.taxRate || 0);
  const useCrmDefault = pos?.config?.useCrmDefaultTax !== false;
  if (useCrmDefault && crmTaxRate > 0 && configured === 0) {
    return crmTaxRate;
  }
  return configured;
}

type MenuItemInput = {
  productId?: string;
  product?: string;
  quantity?: number;
  price?: number;
  modifiers?: { group?: string; option?: string; priceDelta?: number }[];
  note?: string;
  station?: string;
  prepStatus?: string;
};

/**
 * Resolve a cart line against the trusted product record. Client supplied
 * prices are ignored for catalogue products; modifier deltas are taken from the
 * product definition so a tampered request cannot change the sale price.
 */
async function resolveOrderItems(items: MenuItemInput[], defaultTaxRate = 0, useProductTax = true) {
  const resolved: any[] = [];
  for (const raw of items || []) {
    const productId = raw.productId || raw.product;
    if (!productId) continue;
    const product = await ProductModel.findOne({ _id: productId, removed: false }).exec();
    if (!product) {
      const error: any = new Error(`Product not found: ${productId}`);
      error.status = 400;
      throw error;
    }
    if (product.enabled === false) {
      const error: any = new Error(`Product "${product.name}" is currently unavailable`);
      error.status = 400;
      throw error;
    }
    const quantity = Math.max(1, Number(raw.quantity) || 1);

    let unitPrice = Number(product.price) || 0;
    const modifiers: { group: string; option: string; priceDelta: number }[] = [];
    for (const incoming of raw.modifiers || []) {
      const group = (product.modifierGroups || []).find(
        (g: any) => String(g.name).toLowerCase() === String(incoming.group || '').toLowerCase()
      );
      if (!group) continue;
      const option = (group.options || []).find(
        (o: any) => String(o.name).toLowerCase() === String(incoming.option || '').toLowerCase()
      );
      if (!option) continue;
      unitPrice = calculate.add(unitPrice, Number(option.priceDelta) || 0);
      modifiers.push({
        group: group.name,
        option: option.name,
        priceDelta: Number(option.priceDelta) || 0,
      });
    }

    unitPrice = round2(unitPrice);
    const lineTotal = round2(calculate.multiply(unitPrice, quantity));
    const itemTaxRate =
      useProductTax && Number(product.taxRate) > 0 ? Number(product.taxRate) : Number(defaultTaxRate) || 0;
    const taxAmount = round2(calculate.multiply(lineTotal, itemTaxRate / 100));
    const prepStatus =
      raw.prepStatus && ['queued', 'preparing', 'ready', 'served'].includes(raw.prepStatus)
        ? raw.prepStatus
        : 'queued';

    resolved.push({
      product: product._id,
      itemName: product.name,
      quantity,
      basePrice: Number(product.price) || 0,
      price: unitPrice,
      taxRate: itemTaxRate,
      taxAmount,
      total: lineTotal,
      modifiers,
      note: raw.note || '',
      station: raw.station || product.station || 'kitchen',
      prepStatus,
    });
  }
  return resolved;
}

async function validateStockAvailability(items: any[]) {
  const demandByProduct = new Map<string, { quantity: number; itemName: string }>();
  for (const item of items || []) {
    if (!item.product) continue;
    const key = String(typeof item.product === 'object' ? item.product._id : item.product);
    const prev = demandByProduct.get(key) || { quantity: 0, itemName: item.itemName || 'Item' };
    prev.quantity += Math.max(1, Number(item.quantity) || 1);
    demandByProduct.set(key, prev);
  }

  for (const [productId, demand] of demandByProduct.entries()) {
    const product = await ProductModel.findOne({ _id: productId, removed: false }).exec();
    if (!product) {
      const error: any = new Error(`Product not found: ${demand.itemName}`);
      error.status = 400;
      throw error;
    }
    if (product.enabled === false) {
      const error: any = new Error(`Product "${product.name}" is disabled`);
      error.status = 400;
      throw error;
    }
    if (product.trackStock && !product.allowBackorder) {
      const available = (product.stockQuantity || 0) - (product.reservedQuantity || 0);
      if (available < demand.quantity) {
        const error: any = new Error(
          `Insufficient stock for "${product.name}". Available: ${Math.max(0, available)}, requested: ${demand.quantity}`
        );
        error.status = 400;
        throw error;
      }
    }
  }
}

function summarizeItems(
  items: any[],
  pos: any,
  options: { defaultTaxRate?: number; taxRate?: number; serviceChargeRate?: number; discount?: number; tip?: number }
) {
  const subTotal = round2(items.reduce((sum, item) => calculate.add(sum, item.total), 0));
  const fallbackTaxRate =
    options.taxRate !== undefined
      ? Math.max(0, Number(options.taxRate) || 0)
      : Math.max(0, Number(options.defaultTaxRate ?? pos.config?.taxRate ?? 0));

  const hasCustomItemRates =
    options.taxRate === undefined &&
    items.some((item) => item.taxRate !== undefined && Number(item.taxRate) !== fallbackTaxRate);

  let taxTotal = 0;
  let taxRate = fallbackTaxRate;
  if (hasCustomItemRates) {
    taxTotal = round2(
      items.reduce((sum, item) => {
        const rate = item.taxRate !== undefined ? Number(item.taxRate) || 0 : fallbackTaxRate;
        return calculate.add(sum, round2(calculate.multiply(item.total, rate / 100)));
      }, 0)
    );
    taxRate = subTotal > 0 ? round2((taxTotal / subTotal) * 100) : fallbackTaxRate;
  } else {
    taxTotal = round2(calculate.multiply(subTotal, taxRate / 100));
  }

  const serviceChargeRate = Math.max(0, Number(options.serviceChargeRate ?? pos.config?.serviceChargeRate ?? 0));
  const serviceCharge = round2(calculate.multiply(subTotal, serviceChargeRate / 100));
  const discount = round2(Math.min(Math.max(0, Number(options.discount) || 0), subTotal));
  const tip = pos.config?.enableTips === false ? 0 : round2(Math.max(0, Number(options.tip) || 0));
  let total = calculate.add(subTotal, taxTotal);
  total = calculate.add(total, serviceCharge);
  total = calculate.sub(total, discount);
  total = calculate.add(total, tip);
  total = Math.max(0, round2(total));

  return {
    subTotal,
    taxRate,
    taxTotal,
    serviceChargeRate,
    serviceCharge,
    discount,
    tip,
    total,
  };
}

async function nextNumber(settingKey: string, fallback: () => number) {
  const value = await increaseBySettingKey({ settingKey });
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  return fallback();
}

async function resolveClient({
  customer,
  customerName,
  customerPhone,
  customerType,
  adminId,
}: {
  customer?: string;
  customerName?: string;
  customerPhone?: string;
  customerType?: string;
  adminId?: string;
}) {
  if (customer && mongoose.Types.ObjectId.isValid(customer)) {
    const existing = await ClientModel.findOne({ _id: customer, removed: false }).exec();
    if (existing) return existing;
  }
  const cleanPhone = String(customerPhone || '').trim();
  if (cleanPhone) {
    let byPhone = await ClientModel.findOne({ phone: cleanPhone, removed: false }).exec();
    if (!byPhone) {
      byPhone = await new ClientModel({
        name: String(customerName || '').trim() || 'POS Customer',
        phone: cleanPhone,
        customerType: customerType === 'wholesale' ? 'wholesale' : 'retail',
        createdBy: adminId,
      }).save();
    }
    return byPhone;
  }
  return null; // guest sale: no Client document is created
}

function sampleCatalog(type: string) {
  if (type === 'pizza') {
    return {
      categories: [
        { name: 'Pizzas', color: '#e74c3c', icon: '🍕', sortOrder: 1 },
        { name: 'Sides', color: '#f39c12', icon: '🍟', sortOrder: 2 },
        { name: 'Drinks', color: '#3498db', icon: '🥤', sortOrder: 3 },
        { name: 'Desserts', color: '#9b59b6', icon: '🍰', sortOrder: 4 },
      ],
      products: [
        { name: 'Margherita', sku: 'PIZ-001', description: 'Classic tomato, mozzarella, basil', categoryIndex: 0, price: 12.99, costPrice: 4.5, stockQuantity: 50, minStock: 10, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 15 },
        { name: 'Pepperoni', sku: 'PIZ-002', description: 'Pepperoni, mozzarella, tomato sauce', categoryIndex: 0, price: 14.99, costPrice: 5.0, stockQuantity: 50, minStock: 10, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 15 },
        { name: 'BBQ Chicken', sku: 'PIZ-003', description: 'BBQ sauce, chicken, red onions, coriander', categoryIndex: 0, price: 16.99, costPrice: 6.0, stockQuantity: 30, minStock: 8, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 18 },
        { name: 'Vegetarian', sku: 'PIZ-004', description: 'Bell peppers, mushrooms, olives, onions', categoryIndex: 0, price: 15.99, costPrice: 5.5, stockQuantity: 40, minStock: 10, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 16 },
        { name: 'Meat Lovers', sku: 'PIZ-005', description: 'Pepperoni, sausage, bacon, ham', categoryIndex: 0, price: 17.99, costPrice: 6.5, stockQuantity: 30, minStock: 8, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 18 },
        { name: 'Garlic Bread', sku: 'SID-001', description: 'Toasted bread with garlic butter', categoryIndex: 1, price: 4.99, costPrice: 1.5, stockQuantity: 100, minStock: 20, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 8 },
        { name: 'Chicken Wings', sku: 'SID-002', description: '8pcs Buffalo or BBQ wings', categoryIndex: 1, price: 9.99, costPrice: 3.5, stockQuantity: 50, minStock: 15, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 12 },
        { name: 'Caesar Salad', sku: 'SID-003', description: 'Romaine, croutons, parmesan, caesar dressing', categoryIndex: 1, price: 7.99, costPrice: 2.5, stockQuantity: 40, minStock: 10, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 6 },
        { name: 'Coca Cola', sku: 'DRK-001', description: '330ml can', categoryIndex: 2, price: 2.49, costPrice: 0.8, stockQuantity: 200, minStock: 50, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 1 },
        { name: 'Sprite', sku: 'DRK-002', description: '330ml can', categoryIndex: 2, price: 2.49, costPrice: 0.8, stockQuantity: 200, minStock: 50, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 1 },
        { name: 'Bottled Water', sku: 'DRK-003', description: '500ml', categoryIndex: 2, price: 1.99, costPrice: 0.5, stockQuantity: 300, minStock: 50, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 1 },
        { name: 'Chocolate Lava Cake', sku: 'DST-001', description: 'Warm chocolate cake with vanilla ice cream', categoryIndex: 3, price: 6.99, costPrice: 2.5, stockQuantity: 30, minStock: 8, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 7 },
        { name: 'Tiramisu', sku: 'DST-002', description: 'Classic Italian dessert', categoryIndex: 3, price: 5.99, costPrice: 2.0, stockQuantity: 25, minStock: 8, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 4 },
      ],
    };
  }
  return {
    categories: [
      { name: 'Hot Coffee', color: '#8B4513', icon: '☕', sortOrder: 1 },
      { name: 'Cold Coffee', color: '#3498db', icon: '🧊', sortOrder: 2 },
      { name: 'Tea', color: '#27ae60', icon: '🍵', sortOrder: 3 },
      { name: 'Pastries', color: '#f39c12', icon: '🥐', sortOrder: 4 },
      { name: 'Add-ons', color: '#9b59b6', icon: '🥛', sortOrder: 5 },
    ],
    products: [
      { name: 'Espresso', sku: 'COF-001', description: 'Single shot of rich espresso', categoryIndex: 0, price: 2.5, costPrice: 0.3, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 2 },
      { name: 'Double Espresso', sku: 'COF-002', description: 'Double shot of rich espresso', categoryIndex: 0, price: 3.5, costPrice: 0.5, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 2 },
      { name: 'Americano', sku: 'COF-003', description: 'Espresso with hot water', categoryIndex: 0, price: 3.0, costPrice: 0.3, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 3 },
      { name: 'Cappuccino', sku: 'COF-004', description: 'Espresso, steamed milk, foam', categoryIndex: 0, price: 4.5, costPrice: 0.8, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 3 },
      { name: 'Latte', sku: 'COF-005', description: 'Espresso with steamed milk', categoryIndex: 0, price: 4.5, costPrice: 0.8, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 3 },
      { name: 'Flat White', sku: 'COF-006', description: 'Espresso with microfoam milk', categoryIndex: 0, price: 4.75, costPrice: 0.8, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 3 },
      { name: 'Mocha', sku: 'COF-007', description: 'Espresso, chocolate, steamed milk', categoryIndex: 0, price: 5.0, costPrice: 1.0, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 4 },
      { name: 'Iced Americano', sku: 'COF-008', description: 'Espresso over ice with water', categoryIndex: 1, price: 3.5, costPrice: 0.3, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 3 },
      { name: 'Iced Latte', sku: 'COF-009', description: 'Espresso over ice with milk', categoryIndex: 1, price: 4.75, costPrice: 0.8, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 3 },
      { name: 'Cold Brew', sku: 'COF-010', description: 'Steeped 18 hours, smooth & strong', categoryIndex: 1, price: 4.5, costPrice: 0.6, stockQuantity: 500, minStock: 100, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 2 },
      { name: 'Frappuccino', sku: 'COF-011', description: 'Blended coffee with ice cream', categoryIndex: 1, price: 5.5, costPrice: 1.2, stockQuantity: 200, minStock: 50, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 4 },
      { name: 'Earl Grey', sku: 'TEA-001', description: 'Classic bergamot black tea', categoryIndex: 2, price: 3.0, costPrice: 0.25, stockQuantity: 500, minStock: 100, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 3 },
      { name: 'Green Tea', sku: 'TEA-002', description: 'Premium Japanese green tea', categoryIndex: 2, price: 3.0, costPrice: 0.25, stockQuantity: 500, minStock: 100, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 3 },
      { name: 'Chai Latte', sku: 'TEA-003', description: 'Spiced tea with steamed milk', categoryIndex: 2, price: 4.5, costPrice: 0.7, stockQuantity: 500, minStock: 100, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 3 },
      { name: 'Croissant', sku: 'PAS-001', description: 'Buttery, flaky French croissant', categoryIndex: 3, price: 3.5, costPrice: 1.0, stockQuantity: 50, minStock: 10, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 1 },
      { name: 'Chocolate Croissant', sku: 'PAS-002', description: 'Croissant filled with chocolate', categoryIndex: 3, price: 4.0, costPrice: 1.2, stockQuantity: 40, minStock: 10, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 1 },
      { name: 'Cinnamon Roll', sku: 'PAS-003', description: 'Warm cinnamon roll with icing', categoryIndex: 3, price: 4.5, costPrice: 1.3, stockQuantity: 30, minStock: 8, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 1 },
      { name: 'Blueberry Muffin', sku: 'PAS-004', description: 'Fresh blueberry muffin', categoryIndex: 3, price: 3.75, costPrice: 1.1, stockQuantity: 40, minStock: 10, unit: 'pcs', trackStock: true, station: 'kitchen', prepTime: 1 },
      { name: 'Extra Shot', sku: 'ADD-001', description: 'Additional espresso shot', categoryIndex: 4, price: 0.75, costPrice: 0.15, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 1 },
      { name: 'Syrup (Vanilla/Caramel/Hazelnut)', sku: 'ADD-002', description: 'Flavoured syrup pump', categoryIndex: 4, price: 0.5, costPrice: 0.1, stockQuantity: 1000, minStock: 200, unit: 'pcs', trackStock: false, station: 'barista', prepTime: 1 },
      { name: 'Oat Milk', sku: 'ADD-003', description: 'Oat milk alternative', categoryIndex: 4, price: 0.75, costPrice: 0.2, stockQuantity: 200, minStock: 50, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 1 },
      { name: 'Almond Milk', sku: 'ADD-004', description: 'Almond milk alternative', categoryIndex: 4, price: 0.75, costPrice: 0.2, stockQuantity: 200, minStock: 50, unit: 'pcs', trackStock: true, station: 'barista', prepTime: 1 },
    ],
  };
}

function modifierGroupsFor(type: string, categoryName: string) {
  const isDrink = /coffee|tea|drink/i.test(categoryName);
  const isPizza = /pizza/i.test(categoryName);
  if (type === 'pizza' && isPizza) {
    return [
      {
        name: 'Size',
        required: true,
        multiple: false,
        min: 1,
        max: 1,
        options: [
          { name: 'Small', priceDelta: -2, isDefault: false },
          { name: 'Medium', priceDelta: 0, isDefault: true },
          { name: 'Large', priceDelta: 3, isDefault: false },
        ],
      },
      {
        name: 'Crust',
        required: true,
        multiple: false,
        min: 1,
        max: 1,
        options: [
          { name: 'Thin', priceDelta: 0, isDefault: true },
          { name: 'Regular', priceDelta: 1, isDefault: false },
          { name: 'Stuffed', priceDelta: 2.5, isDefault: false },
          { name: 'Gluten-Free', priceDelta: 2, isDefault: false },
        ],
      },
      {
        name: 'Toppings',
        required: false,
        multiple: true,
        min: 0,
        max: 5,
        options: [
          { name: 'Extra Cheese', priceDelta: 1.5 },
          { name: 'Pepperoni', priceDelta: 2 },
          { name: 'Mushrooms', priceDelta: 1 },
          { name: 'Olives', priceDelta: 1 },
          { name: 'Bacon', priceDelta: 2.5 },
        ],
      },
    ];
  }
  if (isDrink) {
    return [
      {
        name: 'Size',
        required: true,
        multiple: false,
        min: 1,
        max: 1,
        options: [
          { name: 'Small', priceDelta: -0.5 },
          { name: 'Medium', priceDelta: 0, isDefault: true },
          { name: 'Large', priceDelta: 0.75 },
        ],
      },
      {
        name: 'Temperature',
        required: true,
        multiple: false,
        min: 1,
        max: 1,
        options: [
          { name: 'Hot', priceDelta: 0, isDefault: true },
          { name: 'Iced', priceDelta: 0.25 },
        ],
      },
      {
        name: 'Milk',
        required: false,
        multiple: false,
        min: 0,
        max: 1,
        options: [
          { name: 'Whole', priceDelta: 0, isDefault: true },
          { name: 'Oat', priceDelta: 0.75 },
          { name: 'Almond', priceDelta: 0.75 },
          { name: 'Soy', priceDelta: 0.5 },
        ],
      },
      {
        name: 'Extras',
        required: false,
        multiple: true,
        min: 0,
        max: 4,
        options: [
          { name: 'Extra Shot', priceDelta: 0.75 },
          { name: 'Vanilla Syrup', priceDelta: 0.5 },
          { name: 'Caramel Syrup', priceDelta: 0.5 },
          { name: 'Whipped Cream', priceDelta: 0.5 },
        ],
      },
    ];
  }
  return [];
}

function modelController() {
  const Model = mongoose.model('POS');
  const methods = createCRUDController('POS');

  methods.create = async (req: Request, res: Response) => {
    const existing = await Model.findOne({ removed: false }).exec();
    if (existing) {
      return res.status(409).json({ success: false, result: existing, message: 'Only one POS is allowed. Edit the existing one.' });
    }
    const adminId = (req as AuthenticatedRequest).admin?._id;
    const crmDefaults = await loadCrmPosDefaults();
    const incomingConfig = req.body?.config && typeof req.body.config === 'object' ? req.body.config : {};
    const mergedConfig = {
      currency: crmDefaults.currency,
      taxRate: crmDefaults.taxRate,
      useCrmDefaultTax: incomingConfig.taxRate === undefined,
      useProductTax: true,
      enableTips: true,
      tipPercentages: [10, 15, 20],
      requireCustomer: false,
      printReceipt: true,
      ...incomingConfig,
    };
    const result = await new Model({ ...req.body, config: mergedConfig, removed: false, createdBy: adminId }).save();
    return res.status(200).json({ success: true, result, message: 'POS created successfully' });
  };

  methods.update = async (req: Request, res: Response) => {
    const { id } = req.params;
    const pos = await Model.findOne({ _id: id, removed: false }).exec();
    if (!pos) {
      return res.status(404).json({ success: false, result: null, message: 'POS not found' });
    }
    const body = req.body || {};
    if (typeof body.name === 'string' && body.name.trim()) pos.name = body.name.trim();
    if (body.type && ['coffee_shop', 'pizza', 'restaurant', 'retail', 'custom'].includes(body.type)) {
      pos.type = body.type;
    }
    if (typeof body.enabled === 'boolean') pos.enabled = body.enabled;
    if (Array.isArray(body.categories)) pos.categories = body.categories;
    if (body.config && typeof body.config === 'object' && !Array.isArray(body.config)) {
      const currentConfig = pos.config?.toObject ? pos.config.toObject() : pos.config || {};
      pos.config = { ...currentConfig, ...body.config };
    }
    pos.updated = new Date();
    await pos.save();
    return res.status(200).json({ success: true, result: pos, message: 'POS settings updated' });
  };

  // ------------------------------------------------------------------
  // Sample data
  // ------------------------------------------------------------------
  methods.initializeSample = async (req: Request, res: Response) => {
    const { type = 'coffee_shop' } = req.body || {};
    const posId =
      (req.params && (req.params as any).id) ||
      (req.body && req.body.posId) ||
      (await Model.findOne({ removed: false }).select('_id').exec())?._id;
    const adminId = (req as AuthenticatedRequest).admin?._id;

    try {
      const catalog = sampleCatalog(type);

      let pos: any;
      if (posId) {
        pos = await Model.findOne({ _id: posId, removed: false }).exec();
        if (!pos) {
          return res.status(404).json({ success: false, result: null, message: 'POS not found' });
        }
        pos.name = pos.name || (type === 'pizza' ? 'Pizza Palace POS' : 'Coffee Corner POS');
        pos.type = type;
        pos.config = {
          ...(pos.config?.toObject ? pos.config.toObject() : pos.config),
          currency: 'INR',
          taxRate: 8.5,
          useCrmDefaultTax: false,
          serviceChargeRate: 0,
          receiptFooter: type === 'pizza' ? 'Thank you for choosing Pizza Palace!' : 'Thank you for visiting Coffee Corner!',
          enableTips: true,
          tipPercentages: [10, 15, 20],
          requireCustomer: false,
          printReceipt: true,
        };
        pos.categories = catalog.categories;
        await pos.save();
      } else {
        pos = await new Model({
          name: type === 'pizza' ? 'Pizza Palace POS' : 'Coffee Corner POS',
          type,
          config: {
            currency: 'INR',
            taxRate: 8.5,
            useCrmDefaultTax: false,
            serviceChargeRate: 0,
            receiptFooter: type === 'pizza' ? 'Thank you for choosing Pizza Palace!' : 'Thank you for visiting Coffee Corner!',
            enableTips: true,
            tipPercentages: [10, 15, 20],
            requireCustomer: false,
            printReceipt: true,
          },
          categories: catalog.categories,
          createdBy: adminId,
        }).save();
      }

      // Categories (reuse existing by name when re-initializing).
      const categories: any[] = [];
      for (const cat of catalog.categories) {
        let category = await ProductCategoryModel.findOne({ name: cat.name, removed: false }).exec();
        if (!category) {
          category = await new ProductCategoryModel({ name: cat.name, enabled: true, createdBy: adminId }).save();
        }
        categories.push(category);
      }

      const products: any[] = [];
      for (const p of catalog.products as any[]) {
        const category = categories[p.categoryIndex];
        let product = await ProductModel.findOne({ sku: p.sku, removed: false }).exec();
        const payload = {
          name: p.name,
          sku: p.sku,
          description: p.description,
          category: category?._id,
          price: p.price,
          costPrice: p.costPrice,
          stockQuantity: p.stockQuantity,
          minStock: p.minStock,
          unit: p.unit,
          taxRate: 8.5,
          trackStock: p.trackStock,
          station: p.station,
          prepTime: p.prepTime,
          modifierGroups: modifierGroupsFor(type, category?.name || ''),
          createdBy: adminId,
        };
        if (product) {
          Object.assign(product, payload);
          await product.save();
        } else {
          product = await new ProductModel(payload).save();
        }
        products.push(product);
      }

      // Seed a small floor plan (idempotent by number).
      const existingTables = await POSTableModel.countDocuments({ posId: pos._id, removed: false });
      if (existingTables === 0) {
        const tablePayloads = Array.from({ length: 8 }).map((_, index) => ({
          posId: pos._id,
          name: `Table ${index + 1}`,
          number: String(index + 1),
          seats: index < 4 ? 2 : 4,
          section: index < 4 ? 'Main Floor' : 'Window',
          shape: index % 2 === 0 ? 'square' : 'round',
          x: (index % 4) * 140,
          y: Math.floor(index / 4) * 140,
          createdBy: adminId,
        }));
        await POSTableModel.insertMany(tablePayloads);
      }

      return res.status(200).json({
        success: true,
        result: { pos, categories, products: products.length },
        message: `${type === 'pizza' ? 'Pizza Palace' : 'Coffee Corner'} POS initialised with sample data`,
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to initialise POS sample data',
      });
    }
  };

  // ------------------------------------------------------------------
  // Menu (categories + products + modifiers + tables + shift)
  // ------------------------------------------------------------------
  const syncPosTables = async (rawTables: any[]) => {
    const occupiedTables = rawTables.filter((tbl) => tbl.status === 'occupied');
    const orderIds = occupiedTables
      .map((tbl) =>
        tbl.currentOrder && typeof tbl.currentOrder === 'object' ? tbl.currentOrder._id : tbl.currentOrder
      )
      .filter(Boolean);

    const activeOrders =
      orderIds.length > 0 ? await POSOrderModel.find({ _id: { $in: orderIds }, removed: false }).exec() : [];
    const orderById = new Map<string, any>(activeOrders.map((o: any) => [String(o._id), o]));

    const synced: any[] = [];
    for (const tbl of rawTables) {
      const plain = tbl.toObject ? tbl.toObject() : { ...tbl };
      if (plain.status === 'occupied') {
        const refId =
          plain.currentOrder && typeof plain.currentOrder === 'object'
            ? String(plain.currentOrder._id || '')
            : plain.currentOrder
              ? String(plain.currentOrder)
              : '';
        const linked = refId ? orderById.get(refId) : null;
        const shouldRelease =
          !linked ||
          linked.status === 'cancelled' ||
          (linked.status === 'completed' && linked.kitchenStatus === 'served');

        if (shouldRelease) {
          plain.status = 'available';
          plain.currentOrder = undefined;
          await POSTableModel.findOneAndUpdate(
            { _id: plain._id },
            { status: 'available', currentOrder: undefined, updated: new Date() },
            { new: true }
          ).exec();
        } else {
          plain.currentOrder = {
            _id: linked._id,
            orderNumber: linked.orderNumber,
            status: linked.status,
            kitchenStatus: linked.kitchenStatus,
            paymentStatus: linked.paymentStatus,
            total: linked.total,
          };
        }
      }
      synced.push(plain);
    }
    return synced;
  };

  const releaseTableIfOrderDone = async (order: any) => {
    if (!order?.table) return;
    const isCancelled = order.status === 'cancelled';
    const isPaidAndServed = order.status === 'completed' && order.kitchenStatus === 'served';
    if (!isCancelled && !isPaidAndServed) return;
    const tableId = typeof order.table === 'object' ? (order.table as any)._id : order.table;
    const tbl = await POSTableModel.findOne({ _id: tableId, removed: false }).exec();
    if (tbl && (!tbl.currentOrder || String(tbl.currentOrder) === String(order._id))) {
      tbl.status = 'available';
      tbl.currentOrder = undefined;
      tbl.updated = new Date();
      await tbl.save();
    }
  };

  methods.getMenu = async (req: Request, res: Response) => {
    const { id } = req.params;
    const pos = await Model.findOne({ _id: id, removed: false }).exec();
    if (!pos) {
      return res.status(404).json({ success: false, result: null, message: 'POS not found' });
    }

    const [categories, products, crmDefaults, rawTables, openShift] = await Promise.all([
      ProductCategoryModel.find({ removed: false, enabled: true }).sort({ created: 1 }).exec(),
      ProductModel.find({ removed: false, enabled: true }).populate('category', 'name').exec(),
      loadCrmPosDefaults(),
      POSTableModel.find({ posId: id, removed: false }).sort({ number: 1 }).exec(),
      POSShiftModel.findOne({ posId: id, status: 'open', removed: false }).exec(),
    ]);
    const tables = await syncPosTables(rawTables);

    const effectiveTaxRate = resolveEffectiveTaxRate(pos, crmDefaults.taxRate);
    const useProductTax = pos.config?.useProductTax !== false;

    const mapProduct = (p: any) => ({
      _id: p._id,
      name: p.name,
      description: p.description,
      price: p.price,
      sku: p.sku,
      image: p.image || '',
      taxRate: useProductTax && Number(p.taxRate) > 0 ? Number(p.taxRate) : effectiveTaxRate,
      productTaxRate: Number(p.taxRate) || 0,
      station: p.station || 'kitchen',
      prepTime: p.prepTime || 0,
      trackStock: p.trackStock,
      stockQuantity: p.stockQuantity,
      availableQuantity:
        typeof p.availableQuantity === 'number'
          ? p.availableQuantity
          : (p.stockQuantity || 0) - (p.reservedQuantity || 0),
      minStock: p.minStock,
      allowBackorder: p.allowBackorder,
      modifierGroups: p.modifierGroups || [],
    });

    const activeCategoryIds = new Set(categories.map((cat: any) => cat._id.toString()));
    const menu = categories
      .map((cat: any) => ({
        _id: cat._id,
        name: cat.name,
        color: pos.categories?.find((c: any) => c.name === cat.name)?.color || '#52008c',
        icon: pos.categories?.find((c: any) => c.name === cat.name)?.icon || '📦',
        products: products
          .filter((p: any) => p.category?._id?.toString() === cat._id.toString())
          .map(mapProduct),
      }))
      .filter((c: any) => c.products.length > 0);

    // Surface active products that do not yet belong to an active category.
    const uncategorizedProducts = products
      .filter((p: any) => !p.category?._id || !activeCategoryIds.has(p.category._id.toString()))
      .map(mapProduct);
    if (uncategorizedProducts.length > 0) {
      menu.push({
        _id: '__uncategorized__',
        name: 'Uncategorised',
        color: '#595959',
        icon: '📦',
        products: uncategorizedProducts,
      });
    }

    return res.status(200).json({
      success: true,
      result: {
        pos,
        menu,
        tables,
        openShift,
        crmDefaults: { ...crmDefaults, effectiveTaxRate },
      },
      message: 'POS menu retrieved',
    });
  };

  // ------------------------------------------------------------------
  // Orders: create / hold / list / read / status / cancel / resume
  // ------------------------------------------------------------------
  const buildAndSaveOrder = async (req: Request, status: string) => {
    const { id } = req.params;
    const body = req.body || {};
    const adminId = (req as AuthenticatedRequest).admin?._id;

    const [pos, crmDefaults, openShift] = await Promise.all([
      Model.findOne({ _id: id, removed: false }).exec(),
      loadCrmPosDefaults(),
      POSShiftModel.findOne({ posId: id, status: 'open', removed: false }).exec(),
    ]);
    if (!pos) {
      const error: any = new Error('POS not found');
      error.status = 404;
      throw error;
    }

    const effectiveTaxRate = resolveEffectiveTaxRate(pos, crmDefaults.taxRate);
    const items = await resolveOrderItems(
      body.items || [],
      effectiveTaxRate,
      pos.config?.useProductTax !== false
    );
    if (items.length === 0) {
      const error: any = new Error('No items in order');
      error.status = 400;
      throw error;
    }

    await validateStockAvailability(items);

    const totals = summarizeItems(items, pos, {
      defaultTaxRate: effectiveTaxRate,
      taxRate: body.taxRate,
      serviceChargeRate: body.serviceChargeRate,
      discount: body.discount,
      tip: body.tip,
    });

    const resolvedCustomer = {
      _id: body.customer && mongoose.Types.ObjectId.isValid(body.customer) ? body.customer : undefined,
      name: body.customerName || '',
      phone: body.customerPhone || '',
    };

    if (body.orderId) {
      const existingOrder = await POSOrderModel.findOne({ _id: body.orderId, posId: id, removed: false }).exec();
      if (!existingOrder) {
        const error: any = new Error('Order not found');
        error.status = 404;
        throw error;
      }
      if (['completed', 'cancelled'].includes(existingOrder.status)) {
        const error: any = new Error('Completed or cancelled orders cannot be modified');
        error.status = 409;
        throw error;
      }

      const prevTableId =
        existingOrder.table && typeof existingOrder.table === 'object'
          ? String((existingOrder.table as any)._id || '')
          : existingOrder.table
            ? String(existingOrder.table)
            : '';
      const nextTableId = body.tableId ? String(body.tableId) : '';

      existingOrder.orderType = body.orderType || existingOrder.orderType || 'dine_in';
      existingOrder.table = nextTableId || undefined;
      existingOrder.customer = resolvedCustomer;
      existingOrder.items = items;
      Object.assign(existingOrder, totals);
      existingOrder.currency = pos.config?.currency || crmDefaults.currency || 'INR';
      existingOrder.status = status;
      existingOrder.kitchenStatus = 'pending';
      if (openShift?._id) existingOrder.shift = openShift._id;
      existingOrder.notes = body.notes ?? existingOrder.notes ?? '';
      existingOrder.updated = new Date();
      await existingOrder.save();

      const shouldReserveTable = body.reserveTable !== false;
      if (prevTableId && prevTableId !== nextTableId) {
        const prevTable = await POSTableModel.findOne({ _id: prevTableId, removed: false }).exec();
        if (prevTable && String(prevTable.currentOrder || '') === String(existingOrder._id)) {
          prevTable.status = 'available';
          prevTable.currentOrder = undefined;
          prevTable.updated = new Date();
          await prevTable.save();
        }
      }
      if (nextTableId && shouldReserveTable) {
        await POSTableModel.findOneAndUpdate(
          { _id: nextTableId },
          { status: 'occupied', currentOrder: existingOrder._id, updated: new Date() },
          { new: true }
        ).exec();
      }
      return existingOrder;
    }

    const orderNumber = await nextNumber('last_pos_order_number', () =>
      Math.floor(Date.now() / 1000) % 100000
    );

    const order = await new POSOrderModel({
      posId: id,
      orderNumber,
      orderType: body.orderType || 'dine_in',
      table: body.tableId || undefined,
      customer: resolvedCustomer,
      items,
      ...totals,
      currency: pos.config?.currency || crmDefaults.currency || 'INR',
      status,
      kitchenStatus: 'pending',
      shift: openShift?._id,
      notes: body.notes || '',
      createdBy: adminId,
    }).save();

    if (body.tableId && body.reserveTable !== false) {
      await POSTableModel.findOneAndUpdate(
        { _id: body.tableId },
        { status: 'occupied', currentOrder: order._id, updated: new Date() },
        { new: true }
      ).exec();
    }

    return order;
  };

  methods.holdOrder = async (req: Request, res: Response) => {
    try {
      const order = await buildAndSaveOrder(req, 'held');
      return res.status(200).json({ success: true, result: order, message: 'Order held successfully' });
    } catch (error: unknown) {
      const err = error as { message?: string; status?: number };
      return res.status(err?.status || 500).json({ success: false, result: null, message: err?.message || 'Failed to hold order' });
    }
  };

  methods.createKitchenOrder = async (req: Request, res: Response) => {
    try {
      const order = await buildAndSaveOrder(req, 'preparing');
      return res.status(200).json({ success: true, result: order, message: 'Order sent to kitchen' });
    } catch (error: unknown) {
      const err = error as { message?: string; status?: number };
      return res.status(err?.status || 500).json({ success: false, result: null, message: err?.message || 'Failed to create order' });
    }
  };

  methods.listOrders = async (req: Request, res: Response) => {
    const { id } = req.params;
    const { status, orderType, table, q, from, to, limit = 50 } = req.query as Record<string, string>;

    const query: Record<string, any> = { posId: id, removed: false };
    if (status && status !== 'all') {
      const statuses = String(status).split(',');
      query.status = { $in: statuses };
    }
    if (orderType && orderType !== 'all') query.orderType = orderType;
    if (table) query.table = table;
    if (q) {
      query.$or = [
        { 'customer.name': { $regex: q, $options: 'i' } },
        { 'customer.phone': { $regex: q, $options: 'i' } },
        { notes: { $regex: q, $options: 'i' } },
      ];
    }
    if (from || to) {
      query.created = {};
      if (from) query.created.$gte = new Date(from);
      if (to) query.created.$lte = new Date(to);
    }

    const orders = await POSOrderModel.find(query)
      .sort({ created: -1 })
      .limit(Math.min(Number(limit) || 50, 200))
      .exec();

    return res.status(200).json({ success: true, result: orders, message: 'Orders retrieved' });
  };

  methods.readOrder = async (req: Request, res: Response) => {
    const { orderId } = req.params;
    const order = await POSOrderModel.findOne({ _id: orderId, removed: false }).exec();
    if (!order) {
      return res.status(404).json({ success: false, result: null, message: 'Order not found' });
    }
    return res.status(200).json({ success: true, result: order, message: 'Order retrieved' });
  };

  methods.updateOrderStatus = async (req: Request, res: Response) => {
    const { id, orderId } = req.params;
    const { status, kitchenStatus } = req.body || {};

    const order = await POSOrderModel.findOne({ _id: orderId, posId: id, removed: false }).exec();
    if (!order) {
      return res.status(404).json({ success: false, result: null, message: 'Order not found' });
    }

    const isFinalizedOrder = order.status === 'completed' || order.status === 'cancelled';
    if (!isFinalizedOrder && status) order.status = status;
    if (kitchenStatus) order.kitchenStatus = kitchenStatus;

    if (kitchenStatus === 'in_progress' || status === 'preparing') {
      order.kitchenStatus = 'in_progress';
    }
    if (kitchenStatus === 'ready' || status === 'ready') {
      order.kitchenStatus = 'ready';
      for (const item of order.items || []) {
        if (item.prepStatus === 'queued' || item.prepStatus === 'preparing') {
          item.prepStatus = 'ready';
        }
      }
    }
    if (kitchenStatus === 'served' || status === 'served' || status === 'completed') {
      order.kitchenStatus = 'served';
      for (const item of order.items || []) {
        item.prepStatus = 'served';
      }
    }

    order.updated = new Date();
    await order.save();

    // Release dine-in table once cancelled or once a paid order finishes Production ('served').
    await releaseTableIfOrderDone(order);

    return res.status(200).json({ success: true, result: order, message: 'Order updated' });
  };

  methods.updateOrderItemStatus = async (req: Request, res: Response) => {
    const { id, orderId, itemId } = req.params;
    const { prepStatus } = req.body || {};
    if (!['queued', 'preparing', 'ready', 'served'].includes(prepStatus)) {
      return res.status(400).json({ success: false, result: null, message: 'Invalid prep status' });
    }

    const order = await POSOrderModel.findOne({ _id: orderId, posId: id, removed: false }).exec();
    if (!order) {
      return res.status(404).json({ success: false, result: null, message: 'Order not found' });
    }

    const itemsArr = (order.items || []) as any;
    const item =
      typeof itemsArr.id === 'function'
        ? itemsArr.id(itemId)
        : itemsArr.find((entry: any) => String(entry?._id || '') === String(itemId));
    if (!item) {
      return res.status(404).json({ success: false, result: null, message: 'Order item not found' });
    }
    item.prepStatus = prepStatus;

    const statuses = (order.items as any[]).map((i: any) => i.prepStatus);
    if (statuses.every((s: string) => s === 'served')) {
      order.kitchenStatus = 'served';
      if (order.status !== 'completed') order.status = 'served';
    } else if (statuses.every((s: string) => s === 'ready' || s === 'served')) {
      order.kitchenStatus = 'ready';
      if (order.status === 'preparing') order.status = 'ready';
    } else if (statuses.some((s: string) => s === 'preparing' || s === 'ready' || s === 'served')) {
      order.kitchenStatus = 'in_progress';
      if (order.status === 'open' || order.status === 'held') order.status = 'preparing';
    }
    order.updated = new Date();
    await order.save();

    await releaseTableIfOrderDone(order);

    return res.status(200).json({ success: true, result: order, message: 'Item updated' });
  };

  methods.cancelOrder = async (req: Request, res: Response) => {
    const { id, orderId } = req.params;
    const adminId = (req as AuthenticatedRequest).admin?._id;
    const order = await POSOrderModel.findOne({ _id: orderId, posId: id, removed: false }).exec();

    if (!order) {
      return res.status(404).json({ success: false, result: null, message: 'Order not found' });
    }
    if (order.status === 'cancelled') {
      return res.status(400).json({ success: false, result: null, message: 'Order is already cancelled' });
    }

    const wasCompleted = order.status === 'completed';

    if (wasCompleted) {
      const stockService = require('@/services/stockService');
      const invoiceId = order.invoice ? String(typeof order.invoice === 'object' ? (order.invoice as any)._id : order.invoice) : '';
      for (const item of order.items || []) {
        if (!item.product || !item.quantity) continue;
        await stockService.restoreStock({
          productId: typeof item.product === 'object' ? (item.product as any)._id : item.product,
          quantity: item.quantity,
          reference: invoiceId || String(order._id),
          referenceModel: invoiceId ? 'Invoice' : 'POSOrder',
          notes: `POS order #${order.orderNumber || order._id} cancelled/voided`,
          createdBy: adminId,
        });
      }
      if (invoiceId) {
        await InvoiceModel.findOneAndUpdate(
          { _id: invoiceId },
          { status: 'cancelled', credit: 0, paymentStatus: 'unpaid', updated: new Date() }
        ).exec();
        await PaymentModel.updateMany(
          { invoice: invoiceId, removed: false },
          { $set: { removed: true, updated: new Date() } }
        );
      }
      if (order.customer?.phone) {
        const loyalty = await POSLoyaltyModel.findOne({
          posId: id,
          removed: false,
          phone: order.customer.phone,
        }).exec();
        if (loyalty) {
          loyalty.totalOrders = Math.max(0, (loyalty.totalOrders || 0) - 1);
          loyalty.totalSpent = Math.max(0, round2(calculate.sub(loyalty.totalSpent || 0, order.total || 0)));
          if (order.loyaltyApplied) {
            loyalty.rewardsAvailable = (loyalty.rewardsAvailable || 0) + 1;
          }
          if ((loyalty.stamps || 0) > 0) {
            loyalty.stamps = loyalty.stamps - 1;
          }
          loyalty.updated = new Date();
          await loyalty.save();
        }
      }
    }

    order.status = 'cancelled';
    order.updated = new Date();
    await order.save();

    if (order.table) {
      const tableId = typeof order.table === 'object' ? (order.table as any)._id : order.table;
      const tbl = await POSTableModel.findOne({ _id: tableId, removed: false }).exec();
      if (tbl && (!tbl.currentOrder || String(tbl.currentOrder) === String(order._id))) {
        tbl.status = 'available';
        tbl.currentOrder = undefined;
        tbl.updated = new Date();
        await tbl.save();
      }
    }

    return res.status(200).json({
      success: true,
      result: order,
      message: wasCompleted ? 'Order voided, stock restored and invoice cancelled' : 'Order cancelled',
    });
  };

  // ------------------------------------------------------------------
  // Tables
  // ------------------------------------------------------------------
  methods.listTables = async (req: Request, res: Response) => {
    const { id } = req.params;
    const rawTables = await POSTableModel.find({ posId: id, removed: false }).sort({ number: 1 }).exec();
    const tables = await syncPosTables(rawTables);
    return res.status(200).json({ success: true, result: tables, message: 'Tables retrieved' });
  };

  methods.createTable = async (req: Request, res: Response) => {
    const { id } = req.params;
    const adminId = (req as AuthenticatedRequest).admin?._id;
    const { name, number, seats, section, shape } = req.body || {};
    if (!name) {
      return res.status(400).json({ success: false, result: null, message: 'Table name is required' });
    }
    const table = await new POSTableModel({
      posId: id,
      name,
      number,
      seats: seats || 2,
      section: section || 'Main Floor',
      shape: shape || 'square',
      createdBy: adminId,
    }).save();
    return res.status(200).json({ success: true, result: table, message: 'Table created' });
  };

  methods.updateTable = async (req: Request, res: Response) => {
    const { tableId } = req.params;
    const allowed = ['name', 'number', 'seats', 'section', 'status', 'shape', 'x', 'y', 'currentOrder', 'enabled'];
    const update: Record<string, any> = { updated: new Date() };
    for (const key of allowed) {
      if (req.body && req.body[key] !== undefined) update[key] = req.body[key];
    }
    if (update.status === 'available') update.currentOrder = undefined;
    const table = await POSTableModel.findOneAndUpdate({ _id: tableId, removed: false }, update, { new: true }).exec();
    if (!table) {
      return res.status(404).json({ success: false, result: null, message: 'Table not found' });
    }
    return res.status(200).json({ success: true, result: table, message: 'Table updated' });
  };

  methods.deleteTable = async (req: Request, res: Response) => {
    const { tableId } = req.params;
    const table = await POSTableModel.findOneAndUpdate(
      { _id: tableId, removed: false },
      { removed: true, updated: new Date() },
      { new: true }
    ).exec();
    if (!table) {
      return res.status(404).json({ success: false, result: null, message: 'Table not found' });
    }
    return res.status(200).json({ success: true, result: table, message: 'Table removed' });
  };

  // ------------------------------------------------------------------
  // Kitchen display
  // ------------------------------------------------------------------
  methods.getKdsOrders = async (req: Request, res: Response) => {
    const { id } = req.params;
    const { station } = req.query as Record<string, string>;
    const orders = await POSOrderModel.find({
      posId: id,
      removed: false,
      status: { $in: ['preparing', 'ready', 'open', 'served', 'completed'] },
      kitchenStatus: { $in: ['pending', 'in_progress', 'ready'] },
    })
      .sort({ created: 1 })
      .limit(100)
      .exec();

    const filtered = station && station !== 'all'
      ? orders
          .map((order: any) => {
            const plain = order.toObject();
            plain.items = (plain.items || []).filter((item: any) => (item.station || 'kitchen') === station);
            return plain;
          })
          .filter((order: any) => order.items.length > 0)
      : orders;

    return res.status(200).json({ success: true, result: filtered, message: 'Kitchen orders retrieved' });
  };

  // ------------------------------------------------------------------
  // Shift / cash drawer
  // ------------------------------------------------------------------
  methods.listShifts = async (req: Request, res: Response) => {
    const { id } = req.params;
    const shifts = await POSShiftModel.find({ posId: id, removed: false }).sort({ openedAt: -1 }).limit(50).exec();
    return res.status(200).json({ success: true, result: shifts, message: 'Shifts retrieved' });
  };

  methods.openShift = async (req: Request, res: Response) => {
    const { id } = req.params;
    const adminId = (req as AuthenticatedRequest).admin?._id;
    const { openingFloat = 0, notes = '' } = req.body || {};

    const numericFloat = Number(openingFloat);
    if (!Number.isFinite(numericFloat) || numericFloat < 0) {
      return res.status(400).json({ success: false, result: null, message: 'Opening cash balance cannot be negative' });
    }

    const existing = await POSShiftModel.findOne({ posId: id, status: 'open', removed: false }).exec();
    if (existing) {
      return res.status(200).json({ success: true, result: existing, message: 'A shift is already open' });
    }

    const shift = await new POSShiftModel({
      posId: id,
      status: 'open',
      openedBy: adminId,
      openedAt: new Date(),
      openingFloat: numericFloat,
      expectedCash: numericFloat,
      notes,
      createdBy: adminId,
    }).save();

    return res.status(200).json({ success: true, result: shift, message: 'Shift opened' });
  };

  methods.closeShift = async (req: Request, res: Response) => {
    const { shiftId } = req.params;
    const adminId = (req as AuthenticatedRequest).admin?._id;
    const { closingCash = 0, notes } = req.body || {};

    const numericClosing = Number(closingCash);
    if (!Number.isFinite(numericClosing) || numericClosing < 0) {
      return res.status(400).json({ success: false, result: null, message: 'Closing cash count cannot be negative' });
    }

    const shift = await POSShiftModel.findOne({ _id: shiftId, removed: false, status: 'open' }).exec();
    if (!shift) {
      return res.status(404).json({ success: false, result: null, message: 'Open shift not found' });
    }

    const orders = await POSOrderModel.find({
      shift: shift._id,
      removed: false,
      status: 'completed',
      paymentStatus: { $in: ['paid', 'partially'] },
    }).exec();

    let cashSales = 0;
    let cardSales = 0;
    let mobileSales = 0;
    let otherSales = 0;
    let tips = 0;
    let discounts = 0;
    let totalSales = 0;

    for (const order of orders) {
      tips = calculate.add(tips, order.tip || 0);
      discounts = calculate.add(discounts, order.discount || 0);
      totalSales = calculate.add(totalSales, order.paidTotal ?? order.total ?? 0);
      for (const payment of order.payments || []) {
        const amount = Number(payment.amount) || 0;
        if (payment.method === 'cash') cashSales = calculate.add(cashSales, amount);
        else if (payment.method === 'card') cardSales = calculate.add(cardSales, amount);
        else if (payment.method === 'mobile') mobileSales = calculate.add(mobileSales, amount);
        else otherSales = calculate.add(otherSales, amount);
      }
    }

    const expectedCash = round2(calculate.add(shift.openingFloat || 0, cashSales));
    shift.status = 'closed';
    shift.closedBy = adminId;
    shift.closedAt = new Date();
    shift.closingCash = round2(numericClosing);
    shift.expectedCash = expectedCash;
    shift.difference = round2(calculate.sub(round2(numericClosing), expectedCash));
    shift.totalSales = round2(totalSales);
    shift.cashSales = round2(cashSales);
    shift.cardSales = round2(cardSales);
    shift.mobileSales = round2(mobileSales);
    shift.otherSales = round2(otherSales);
    shift.tips = round2(tips);
    shift.discounts = round2(discounts);
    shift.orders = orders.length;
    if (notes !== undefined) shift.notes = notes;
    shift.updated = new Date();
    await shift.save();

    return res.status(200).json({ success: true, result: shift, message: 'Shift closed' });
  };

  methods.getShiftReport = async (req: Request, res: Response) => {
    const { id } = req.params;
    const open = await POSShiftModel.findOne({ posId: id, status: 'open', removed: false }).exec();

    // Live figures for the current open shift (before closing).
    const live = {
      orders: 0,
      totalSales: 0,
      cashSales: 0,
      cardSales: 0,
      mobileSales: 0,
      otherSales: 0,
      tips: 0,
      discounts: 0,
      expectedCash: Number(open?.openingFloat) || 0,
    };
    if (open) {
      const orders = await POSOrderModel.find({
        shift: open._id,
        removed: false,
        status: 'completed',
        paymentStatus: { $in: ['paid', 'partially'] },
      }).exec();
      for (const order of orders) {
        live.orders += 1;
        live.totalSales = calculate.add(live.totalSales, order.paidTotal ?? order.total ?? 0);
        live.tips = calculate.add(live.tips, order.tip || 0);
        live.discounts = calculate.add(live.discounts, order.discount || 0);
        for (const payment of order.payments || []) {
          const amount = Number(payment.amount) || 0;
          if (payment.method === 'cash') live.cashSales = calculate.add(live.cashSales, amount);
          else if (payment.method === 'card') live.cardSales = calculate.add(live.cardSales, amount);
          else if (payment.method === 'mobile') live.mobileSales = calculate.add(live.mobileSales, amount);
          else live.otherSales = calculate.add(live.otherSales, amount);
        }
      }
      live.expectedCash = round2(calculate.add(open.openingFloat || 0, live.cashSales));
      live.totalSales = round2(live.totalSales);
      live.cashSales = round2(live.cashSales);
      live.cardSales = round2(live.cardSales);
      live.mobileSales = round2(live.mobileSales);
      live.otherSales = round2(live.otherSales);
      live.tips = round2(live.tips);
      live.discounts = round2(live.discounts);
    }

    return res.status(200).json({ success: true, result: { openShift: open, live }, message: 'Shift report' });
  };

  // ------------------------------------------------------------------
  // Customer / loyalty lookup
  // ------------------------------------------------------------------
  methods.lookupCustomer = async (req: Request, res: Response) => {
    const { id } = req.params;
    const { q } = req.query as Record<string, string>;
    const cleanQ = String(q || '').trim();
    if (!cleanQ) {
      return res.status(200).json({ success: true, result: { loyalty: null, client: null, clients: [], recentOrders: [] }, message: 'No query' });
    }

    const regex = { $regex: escapeRegExp(cleanQ), $options: 'i' };
    const [loyalty, clients] = await Promise.all([
      POSLoyaltyModel.findOne({ posId: id, removed: false, $or: [{ phone: regex }, { name: regex }] }).exec(),
      ClientModel.find({ removed: false, $or: [{ phone: regex }, { name: regex }, { email: regex }] })
        .limit(8)
        .exec(),
    ]);
    const client = clients[0] || null;

    let recentOrders: any[] = [];
    const lookupPhone = loyalty?.phone || client?.phone;
    if (lookupPhone) {
      recentOrders = await POSOrderModel.find({ posId: id, removed: false, 'customer.phone': lookupPhone, status: 'completed' })
        .sort({ created: -1 })
        .limit(5)
        .exec();
    } else if (client?._id) {
      recentOrders = await POSOrderModel.find({ posId: id, removed: false, 'customer._id': client._id, status: 'completed' })
        .sort({ created: -1 })
        .limit(5)
        .exec();
    }

    return res.status(200).json({ success: true, result: { loyalty, client, clients, recentOrders }, message: 'Customer lookup' });
  };

  // ------------------------------------------------------------------
  // Settlement
  // ------------------------------------------------------------------
  methods.processSale = async (req: Request, res: Response) => {
    const { id } = req.params;
    const body = req.body || {};
    const adminId = (req as AuthenticatedRequest).admin?._id;

    const [pos, crmDefaults] = await Promise.all([
      Model.findOne({ _id: id, removed: false }).exec(),
      loadCrmPosDefaults(),
    ]);
    if (!pos) {
      return res.status(404).json({ success: false, result: null, message: 'POS not found' });
    }

    // Deduplicate offline sync retries using clientOrderKey.
    if (body.clientOrderKey) {
      const existingByKey = await POSOrderModel.findOne({
        posId: id,
        clientOrderKey: String(body.clientOrderKey),
        removed: false,
        status: 'completed',
      }).exec();
      if (existingByKey) {
        const existingInvoice = existingByKey.invoice
          ? await InvoiceModel.findOne({ _id: existingByKey.invoice, removed: false }).exec()
          : null;
        return res.status(200).json({
          success: true,
          result: {
            invoice: existingInvoice,
            order: existingByKey,
            change: 0,
            paidTotal: existingByKey.paidTotal || 0,
            paymentStatus: existingByKey.paymentStatus || 'paid',
            deduplicated: true,
          },
          message: 'Sale already synced',
        });
      }
    }

    const stockService = require('@/services/stockService');
    const effectiveTaxRate = resolveEffectiveTaxRate(pos, crmDefaults.taxRate);
    const useProductTax = pos.config?.useProductTax !== false;
    const currency = pos.config?.currency || crmDefaults.currency || 'INR';

    try {
      // Resolve the order: settle an existing open/held/kitchen order or build a new one.
      let order: any = null;
      let items: any[] = [];
      let orderType = body.orderType || 'dine_in';
      let tableId = body.tableId;
      let customerName = String(body.customerName || '').trim() || 'Guest';
      let customerPhone = String(body.customerPhone || '').trim();
      let customerId = body.customer;
      let customerType = body.customerType;
      let notes = body.notes || '';

      if (body.orderId) {
        order = await POSOrderModel.findOne({ _id: body.orderId, posId: id, removed: false }).exec();
        if (!order) {
          return res.status(404).json({ success: false, result: null, message: 'Order not found' });
        }
        if (order.status === 'cancelled') {
          return res.status(400).json({ success: false, result: null, message: 'Cancelled orders cannot be settled' });
        }
        if (order.status === 'completed') {
          return res.status(400).json({ success: false, result: null, message: 'This order is already completed' });
        }
        if (Array.isArray(body.items) && body.items.length > 0) {
          items = await resolveOrderItems(body.items, effectiveTaxRate, useProductTax);
        } else {
          items = (order.items || []).map((item: any) => (item.toObject ? item.toObject() : item));
        }
        orderType = body.orderType || order.orderType || orderType;
        const rawTable = order.table as unknown;
        tableId =
          body.tableId !== undefined
            ? body.tableId
            : (rawTable && typeof rawTable === 'object' ? (rawTable as { _id?: string })._id : (rawTable as string)) || tableId;
        customerName = body.customerName || order.customer?.name || customerName;
        customerPhone = body.customerPhone || order.customer?.phone || customerPhone;
        customerId = body.customer || order.customer?._id || customerId;
        notes = body.notes !== undefined ? body.notes : order.notes || notes;
      } else {
        items = await resolveOrderItems(body.items || [], effectiveTaxRate, useProductTax);
      }

      if (items.length === 0) {
        return res.status(400).json({ success: false, result: null, message: 'No items in order' });
      }

      // Resolve / enforce customer requirement.
      const hasCustomer =
        Boolean(customerId && mongoose.Types.ObjectId.isValid(String(customerId))) ||
        Boolean(customerPhone) ||
        (customerName && customerName.toLowerCase() !== 'guest');
      if (pos.config?.requireCustomer && !hasCustomer) {
        return res.status(400).json({
          success: false,
          result: null,
          message: 'Customer selection or phone number is required before checkout',
        });
      }

      // Validate aggregated stock per product before mutating anything.
      await validateStockAvailability(items);

      // Handle loyalty reward redemption when requested.
      let rewardDiscount = 0;
      let loyaltyApplied = false;
      const client = await resolveClient({
        customer: customerId,
        customerName,
        customerPhone,
        customerType,
        adminId,
      });
      const loyaltyPhone = customerPhone || client?.phone || '';
      let existingLoyalty: any = null;
      if (loyaltyPhone) {
        existingLoyalty = await POSLoyaltyModel.findOne({ posId: id, removed: false, phone: loyaltyPhone }).exec();
      }
      if (body.redeemReward) {
        if (!existingLoyalty || (existingLoyalty.rewardsAvailable || 0) < 1) {
          return res.status(400).json({
            success: false,
            result: null,
            message: 'No loyalty rewards available to redeem for this customer',
          });
        }
        const subTotalBeforeReward = round2(items.reduce((sum, item) => calculate.add(sum, item.total), 0));
        const configuredReward = Number(pos.config?.loyaltyRewardAmount) || 0;
        const cheapestItem = Math.min(...items.map((item) => Number(item.price) || 0));
        rewardDiscount =
          configuredReward > 0
            ? Math.min(configuredReward, subTotalBeforeReward)
            : Math.min(Math.max(0, cheapestItem), subTotalBeforeReward);
        loyaltyApplied = rewardDiscount > 0;
      }

      const totals = summarizeItems(items, pos, {
        defaultTaxRate: effectiveTaxRate,
        taxRate: body.taxRate,
        serviceChargeRate: body.serviceChargeRate,
        discount: (Number(body.discount) || 0) + rewardDiscount,
        tip: body.tip,
      });

      // Determine settlement lines.
      const paymentInput: { method?: string; amount?: number; ref?: string }[] =
        Array.isArray(body.payments) && body.payments.length > 0
          ? body.payments
          : [{ method: body.paymentMethod || 'cash', amount: totals.total, ref: '' }];

      for (const line of paymentInput) {
        if (Number(line.amount) < 0) {
          return res.status(400).json({ success: false, result: null, message: 'Payment amounts cannot be negative' });
        }
      }

      const payments = paymentInput
        .map((p) => ({
          method: ['cash', 'card', 'mobile', 'other'].includes(String(p.method)) ? String(p.method) : 'cash',
          amount: round2(Number(p.amount) || 0),
          ref: p.ref || '',
        }))
        .filter((p) => p.amount > 0);

      const paidTotal = round2(payments.reduce((sum, p) => calculate.add(sum, p.amount), 0));
      if (totals.total > 0 && paidTotal <= 0) {
        return res.status(400).json({
          success: false,
          result: null,
          message: 'At least one positive payment line is required',
        });
      }

      const paymentStatus: 'paid' | 'partially' | 'unpaid' =
        paidTotal >= totals.total - 0.005 ? 'paid' : paidTotal > 0 ? 'partially' : 'unpaid';

      const cashPaid = payments
        .filter((p) => p.method === 'cash')
        .reduce((s, p) => calculate.add(s, p.amount), 0);
      const rawCashTendered = cashPaid > 0 ? Number(body.cashTendered) || 0 : 0;
      const change = cashPaid > 0 && rawCashTendered > cashPaid ? round2(calculate.sub(rawCashTendered, cashPaid)) : 0;

      // Reserve the next invoice number atomically.
      const invoiceNumber = await nextNumber('last_invoice_number', () => Date.now());
      const currentYear = new Date().getFullYear();

      const invoiceItems = items.map((item) => {
        const modifierText = (item.modifiers || [])
          .map((m: any) => `${m.group}: ${m.option}`)
          .join(', ');
        const description = [modifierText, item.note].filter(Boolean).join(' • ');
        return {
          product: item.product,
          productSnapshot: { name: item.itemName, price: item.price },
          itemName: modifierText ? `${item.itemName} (${modifierText})` : item.itemName,
          description,
          quantity: item.quantity,
          price: item.price,
          total: item.total,
        };
      });

      const invoiceGrossTotal = round2(calculate.add(totals.total, totals.discount));
      const extraChargeNotes = [
        notes,
        totals.serviceCharge > 0 ? `Service charge: ${totals.serviceCharge}` : '',
        totals.tip > 0 ? `Tip: ${totals.tip}` : '',
        loyaltyApplied ? 'Loyalty reward redeemed' : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const invoice = await new InvoiceModel({
        createdBy: adminId,
        date: new Date(),
        expiredDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        ...(client ? { client: client._id } : { isGuest: true }),
        items: invoiceItems,
        taxRate: totals.taxRate,
        subTotal: totals.subTotal,
        taxTotal: totals.taxTotal,
        total: invoiceGrossTotal,
        currency,
        discount: totals.discount,
        status: 'sent',
        notes: `POS Sale (${orderType})${extraChargeNotes ? ': ' + extraChargeNotes : ''}`,
        number: invoiceNumber,
        year: currentYear,
      }).save();

      // Deduct stock (atomic; restore on any later failure).
      const deducted: { productId: string; quantity: number }[] = [];
      try {
        for (const item of items) {
          if (!item.product) continue;
          await stockService.deductStock({
            productId: item.product,
            quantity: item.quantity,
            reference: invoice._id.toString(),
            referenceModel: 'Invoice',
            notes: `POS Sale - ${pos.name}`,
            createdBy: adminId,
          });
          deducted.push({ productId: item.product, quantity: item.quantity });
        }
      } catch (stockError) {
        // Roll back the invoice and any stock already deducted.
        for (const d of deducted) {
          await stockService.restoreStock({
            productId: d.productId,
            quantity: d.quantity,
            reference: invoice._id.toString(),
            referenceModel: 'Invoice',
            notes: 'POS sale rollback',
            createdBy: adminId,
          });
        }
        await InvoiceModel.findOneAndUpdate({ _id: invoice._id }, { removed: true });
        throw stockError;
      }

      // Link active CRM PaymentModes where available & reserve each payment number atomically.
      const paymentModes = await PaymentModeModel.find({ removed: false, enabled: true }).exec();
      const matchPaymentMode = (method: string) => {
        const patterns: Record<string, RegExp> = {
          cash: /cash/i,
          card: /card|credit|debit/i,
          mobile: /upi|mobile|gpay|phonepe|paytm|wallet/i,
          other: /bank|transfer|other|cheque/i,
        };
        const rx = patterns[method] || /.^/;
        return paymentModes.find((pm: any) => rx.test(String(pm.name || '')))?._id;
      };

      const paymentIds: string[] = [];
      for (const line of payments) {
        if (line.amount <= 0) continue;
        const nextPayNo = await nextNumber('last_payment_number', () => Date.now());
        const matchedModeId = matchPaymentMode(line.method);
        const payment = await new PaymentModel({
          createdBy: adminId,
          number: nextPayNo,
          ...(client ? { client: client._id } : { isGuest: true }),
          invoice: invoice._id,
          ...(matchedModeId ? { paymentMode: matchedModeId } : {}),
          date: new Date(),
          amount: line.amount,
          currency,
          ref: line.ref || '',
          description: `POS ${line.method === 'mobile' ? 'UPI / Mobile' : line.method} payment`,
        }).save();
        paymentIds.push(payment._id);
      }

      const finalPaymentStatus = paymentStatus;
      const updatedInvoice = await InvoiceModel.findOneAndUpdate(
        { _id: invoice._id },
        {
          $set: {
            pdf: `invoice-${invoice._id}.pdf`,
            payment: paymentIds,
            credit: paidTotal,
            paymentStatus: finalPaymentStatus,
          },
        },
        { new: true }
      ).exec();

      const openShift = await POSShiftModel.findOne({ posId: id, status: 'open', removed: false }).exec();

      const prevKitchenStatus = order?.kitchenStatus || 'pending';
      const existingItems = Array.isArray(order?.items) ? order.items : [];
      const productionItems = items.map((item, idx) => {
        if (!order) {
          return { ...item, prepStatus: 'queued' };
        }
        if (prevKitchenStatus === 'served' || order.status === 'served') {
          return { ...item, prepStatus: 'served' };
        }
        const matchedExisting = existingItems[idx];
        const existingProductId = matchedExisting
          ? String(typeof matchedExisting.product === 'object' ? matchedExisting.product?._id : matchedExisting.product || '')
          : '';
        const existingPrep =
          matchedExisting && existingProductId === String(item.product || '')
            ? matchedExisting.prepStatus
            : undefined;
        return {
          ...item,
          prepStatus: existingPrep || (prevKitchenStatus === 'ready' ? 'ready' : 'queued'),
        };
      });
      const nextKitchenStatus = order
        ? prevKitchenStatus === 'served' || order.status === 'served'
          ? 'served'
          : prevKitchenStatus
        : 'pending';

      // Persist the order record (create if selling directly) and route unpaid/unprepared items straight to Production.
      if (!order) {
        const orderNumber = await nextNumber('last_pos_order_number', () =>
          Math.floor(Date.now() / 1000) % 100000
        );
        order = new POSOrderModel({
          posId: id,
          orderNumber,
          orderType,
          table: tableId || undefined,
          customer: {
            _id: client?._id,
            name: customerName !== 'Guest' ? customerName : client?.name || 'Guest',
            phone: customerPhone || client?.phone || '',
          },
          items: productionItems,
          ...totals,
          currency,
          status: 'completed',
          kitchenStatus: nextKitchenStatus,
          payments,
          paidTotal,
          paymentStatus: finalPaymentStatus,
          invoice: invoice._id,
          shift: openShift?._id,
          loyaltyApplied,
          clientOrderKey: body.clientOrderKey ? String(body.clientOrderKey) : undefined,
          notes,
          createdBy: adminId,
        });
        await order.save();
      } else {
        order.orderType = orderType;
        order.table = tableId || order.table;
        order.customer = {
          _id: client?._id,
          name: customerName !== 'Guest' ? customerName : client?.name || order.customer?.name || 'Guest',
          phone: customerPhone || client?.phone || order.customer?.phone || '',
        };
        order.items = productionItems;
        order.status = 'completed';
        order.kitchenStatus = nextKitchenStatus;
        order.payments = payments;
        order.paidTotal = paidTotal;
        order.paymentStatus = finalPaymentStatus;
        order.invoice = invoice._id;
        order.shift = openShift?._id || order.shift;
        order.loyaltyApplied = loyaltyApplied;
        if (body.clientOrderKey) order.clientOrderKey = String(body.clientOrderKey);
        order.notes = notes;
        Object.assign(order, totals);
        order.currency = currency;
        order.updated = new Date();
        await order.save();
      }

      // Occupy table while a paid dine-in order is in Production; release it when already served.
      if (tableId) {
        const tbl = await POSTableModel.findOne({ _id: tableId, removed: false }).exec();
        if (tbl && (!tbl.currentOrder || String(tbl.currentOrder) === String(order._id))) {
          if (order.kitchenStatus === 'served') {
            tbl.status = 'available';
            tbl.currentOrder = undefined;
          } else {
            tbl.status = 'occupied';
            tbl.currentOrder = order._id;
          }
          tbl.updated = new Date();
          await tbl.save();
        }
      }

      // Loyalty stamp & optional reward redemption.
      let loyalty = existingLoyalty;
      if (loyaltyPhone) {
        if (!loyalty) {
          loyalty = await new POSLoyaltyModel({
            posId: id,
            name: customerName !== 'Guest' ? customerName : client?.name || 'POS Customer',
            phone: loyaltyPhone,
            stamps: 0,
            createdBy: adminId,
          }).save();
        }
        if (loyaltyApplied && (loyalty.rewardsAvailable || 0) >= 1) {
          loyalty.rewardsAvailable = (loyalty.rewardsAvailable || 0) - 1;
        }
        loyalty.name = customerName !== 'Guest' ? customerName : loyalty.name;
        loyalty.stamps = (loyalty.stamps || 0) + 1;
        loyalty.totalOrders = (loyalty.totalOrders || 0) + 1;
        loyalty.totalSpent = round2(calculate.add(loyalty.totalSpent || 0, totals.total));
        loyalty.lastOrderAt = new Date();
        for (const item of items) {
          if (item.itemName && !(loyalty.favoriteItems || []).includes(item.itemName)) {
            if ((loyalty.favoriteItems || []).length < 12) loyalty.favoriteItems.push(item.itemName);
          }
        }
        if (loyalty.stamps >= (loyalty.rewardThreshold || 9)) {
          loyalty.stamps = loyalty.stamps - (loyalty.rewardThreshold || 9);
          loyalty.rewardsAvailable = (loyalty.rewardsAvailable || 0) + 1;
          loyalty.totalRewards = (loyalty.totalRewards || 0) + 1;
        }
        loyalty.updated = new Date();
        await loyalty.save();
      }

      return res.status(200).json({
        success: true,
        result: {
          invoice: updatedInvoice,
          order,
          change,
          paidTotal,
          paymentStatus: finalPaymentStatus,
          loyalty,
          rewardDiscount,
        },
        message: 'Sale processed successfully',
      });
    } catch (error: unknown) {
      const err = error as { message?: string; status?: number };
      return res.status(err?.status || 500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to process sale',
      });
    }
  };

  // ------------------------------------------------------------------
  // Analytics
  // ------------------------------------------------------------------
  methods.getAnalytics = async (req: Request, res: Response) => {
    const { id } = req.params;
    const { from, to } = req.query as Record<string, string>;

    const match: Record<string, any> = { posId: new mongoose.Types.ObjectId(id), removed: false, status: 'completed' };
    if (from || to) {
      match.created = {};
      if (from) match.created.$gte = new Date(from);
      if (to) match.created.$lte = new Date(to);
    }

    const orders = await POSOrderModel.find(match).exec();

    let totalSales = 0;
    let totalTips = 0;
    let totalDiscounts = 0;
    let totalTax = 0;
    let totalServiceCharge = 0;
    const byPayment: Record<string, number> = { cash: 0, card: 0, mobile: 0, other: 0 };
    const byOrderType: Record<string, number> = { dine_in: 0, takeaway: 0, delivery: 0 };
    const byHour: Record<string, number> = {};
    const itemCounts: Record<string, { name: string; quantity: number; revenue: number }> = {};

    for (const order of orders) {
      totalSales = calculate.add(totalSales, order.total || 0);
      totalTips = calculate.add(totalTips, order.tip || 0);
      totalDiscounts = calculate.add(totalDiscounts, order.discount || 0);
      totalTax = calculate.add(totalTax, order.taxTotal || 0);
      totalServiceCharge = calculate.add(totalServiceCharge, order.serviceCharge || 0);
      byOrderType[order.orderType || 'dine_in'] = (byOrderType[order.orderType || 'dine_in'] || 0) + 1;
      const hour = order.created ? new Date(order.created).getHours() : 0;
      byHour[String(hour)] = (byHour[String(hour)] || 0) + 1;

      for (const payment of order.payments || []) {
        const key = payment.method || 'other';
        byPayment[key] = calculate.add(byPayment[key] || 0, payment.amount || 0);
      }
      for (const item of order.items || []) {
        const key = item.itemName || 'Item';
        if (!itemCounts[key]) itemCounts[key] = { name: key, quantity: 0, revenue: 0 };
        itemCounts[key].quantity += item.quantity || 0;
        itemCounts[key].revenue = calculate.add(itemCounts[key].revenue, item.total || 0);
      }
    }

    const topItems = Object.values(itemCounts)
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10);

    const hourly = Array.from({ length: 24 }).map((_, hour) => ({
      hour,
      orders: byHour[String(hour)] || 0,
    }));

    return res.status(200).json({
      success: true,
      result: {
        orderCount: orders.length,
        totalSales: round2(totalSales),
        totalTips: round2(totalTips),
        totalDiscounts: round2(totalDiscounts),
        totalTax: round2(totalTax),
        totalServiceCharge: round2(totalServiceCharge),
        averageTicket: orders.length ? round2(calculate.divide(totalSales, orders.length)) : 0,
        byPayment,
        byOrderType,
        hourly,
        topItems,
      },
      message: 'POS analytics',
    });
  };

  return methods;
}

module.exports = modelController();

export {};
