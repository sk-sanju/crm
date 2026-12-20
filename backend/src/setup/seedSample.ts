const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env.local') });
require('../registerAliases');

const { connectDatabase, disconnectDatabase, getDatabaseUrl } = require('../config/database');
const { model } = require('../db/pgOrm');
require('../models/coreModels/Admin');
require('../models/appModels/Client');
require('../models/appModels/InventoryStock');
require('../models/appModels/Lead');
require('../models/appModels/Product');
require('../models/appModels/ProductCategory');

const { syncLeadCustomer } = require('../controllers/appControllers/leadController/convertLeadToClient');

interface SampleCategory {
  name: string;
  description: string;
}

interface SampleProduct {
  name: string;
  sku: string;
  categoryName: string;
  description: string;
  price: number;
  costPrice: number;
  stockQuantity: number;
  minStock: number;
  unit: string;
  taxRate: number;
  station: 'kitchen' | 'barista' | 'counter';
  prepTime?: number;
}

interface SampleLead {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company?: string;
  jobTitle?: string;
  address: string;
  country: string;
  status: 'new' | 'reached' | 'interested' | 'purchased' | 'not interested';
  buyerType: 'retail' | 'wholesale';
  source: string;
  notes: string;
}

export const SAMPLE_CATEGORIES: SampleCategory[] = [
  {
    name: 'Electronics & Gadgets',
    description: 'Smart accessories, audio devices, and computer peripherals',
  },
  {
    name: 'Office & Stationery',
    description: 'Workstation supplies, notebooks, and desk essentials',
  },
  {
    name: 'Home & Kitchen',
    description: 'Everyday utility appliances, drinkware, and storage items',
  },
  {
    name: 'Beverages & Refreshments',
    description: 'Specialty coffee, tea blends, and chilled drinks',
  },
  {
    name: 'Bakery & Snacks',
    description: 'Freshly prepared sandwiches, puffs, and baked treats',
  },
];

export const SAMPLE_PRODUCTS: SampleProduct[] = [
  {
    name: 'Wireless Mouse Pro',
    sku: 'SKU-EL-101',
    categoryName: 'Electronics & Gadgets',
    description: 'Ergonomic dual-mode wireless mouse with silent clicks',
    price: 899,
    costPrice: 540,
    stockQuantity: 45,
    minStock: 10,
    unit: 'pcs',
    taxRate: 18,
    station: 'counter',
  },
  {
    name: 'USB-C Fast Charger 65W',
    sku: 'SKU-EL-102',
    categoryName: 'Electronics & Gadgets',
    description: 'GaN compact 65W USB-C PD charger for laptops and phones',
    price: 1499,
    costPrice: 920,
    stockQuantity: 30,
    minStock: 8,
    unit: 'pcs',
    taxRate: 18,
    station: 'counter',
  },
  {
    name: 'Bluetooth Neckband Earphones',
    sku: 'SKU-EL-103',
    categoryName: 'Electronics & Gadgets',
    description: '24-hour battery wireless neckband with dual-mic noise reduction',
    price: 1299,
    costPrice: 780,
    stockQuantity: 25,
    minStock: 5,
    unit: 'pcs',
    taxRate: 18,
    station: 'counter',
  },
  {
    name: 'Executive A5 Hardbound Notebook',
    sku: 'SKU-OF-201',
    categoryName: 'Office & Stationery',
    description: '200-page 100 GSM ruled hardbound office journal',
    price: 249,
    costPrice: 120,
    stockQuantity: 80,
    minStock: 15,
    unit: 'pcs',
    taxRate: 12,
    station: 'counter',
  },
  {
    name: 'Gel Pen Pack (10 Pens)',
    sku: 'SKU-OF-202',
    categoryName: 'Office & Stationery',
    description: 'Smooth 0.5mm blue waterproof gel pen value box',
    price: 150,
    costPrice: 80,
    stockQuantity: 100,
    minStock: 20,
    unit: 'box',
    taxRate: 12,
    station: 'counter',
  },
  {
    name: 'Insulated Steel Flask 1L',
    sku: 'SKU-HK-301',
    categoryName: 'Home & Kitchen',
    description: 'Double-wall stainless steel vacuum flask for 24h temperature hold',
    price: 799,
    costPrice: 460,
    stockQuantity: 35,
    minStock: 8,
    unit: 'pcs',
    taxRate: 18,
    station: 'counter',
  },
  {
    name: 'Ceramic Coffee Mug Set',
    sku: 'SKU-HK-302',
    categoryName: 'Home & Kitchen',
    description: 'Matte glazed ceramic mugs (set of 2, 320ml each)',
    price: 499,
    costPrice: 270,
    stockQuantity: 40,
    minStock: 10,
    unit: 'set',
    taxRate: 12,
    station: 'counter',
  },
  {
    name: 'Filter Coffee',
    sku: 'SKU-BV-401',
    categoryName: 'Beverages & Refreshments',
    description: 'Traditional South Indian decoction coffee with frothed milk',
    price: 90,
    costPrice: 28,
    stockQuantity: 120,
    minStock: 20,
    unit: 'cup',
    taxRate: 5,
    station: 'barista',
    prepTime: 4,
  },
  {
    name: 'Masala Chai',
    sku: 'SKU-BV-402',
    categoryName: 'Beverages & Refreshments',
    description: 'Assam CTC brewed with freshly crushed ginger and cardamom',
    price: 60,
    costPrice: 18,
    stockQuantity: 150,
    minStock: 25,
    unit: 'cup',
    taxRate: 5,
    station: 'barista',
    prepTime: 4,
  },
  {
    name: 'Paneer Tikka Sandwich',
    sku: 'SKU-BK-501',
    categoryName: 'Bakery & Snacks',
    description: 'Grilled sourdough sandwich stuffed with spiced paneer and mint mayo',
    price: 180,
    costPrice: 75,
    stockQuantity: 50,
    minStock: 10,
    unit: 'pcs',
    taxRate: 5,
    station: 'kitchen',
    prepTime: 8,
  },
  {
    name: 'Butter Croissant',
    sku: 'SKU-BK-502',
    categoryName: 'Bakery & Snacks',
    description: 'Flaky French-style laminated butter croissant',
    price: 120,
    costPrice: 45,
    stockQuantity: 60,
    minStock: 12,
    unit: 'pcs',
    taxRate: 5,
    station: 'kitchen',
    prepTime: 5,
  },
];

export const SAMPLE_LEADS: SampleLead[] = [
  {
    firstName: 'Aarav',
    lastName: 'Sharma',
    email: 'aarav.sharma@example.in',
    phone: '+91 98401 11223',
    address: 'Anna Nagar, Chennai',
    country: 'India',
    status: 'new',
    buyerType: 'retail',
    source: 'Website',
    notes: 'Enquired about wireless accessories pricing and warranty.',
  },
  {
    firstName: 'Priya',
    lastName: 'Nair',
    email: 'priya.nair@example.in',
    phone: '+91 98402 22334',
    address: 'Indiranagar, Bengaluru',
    country: 'India',
    status: 'reached',
    buyerType: 'retail',
    source: 'WhatsApp',
    notes: 'Shared product catalogue PDF via WhatsApp.',
  },
  {
    firstName: 'Karthik',
    lastName: 'Subramanian',
    email: 'karthik@srilakshmienterprises.in',
    phone: '+91 98403 33445',
    company: 'Sri Lakshmi Enterprises',
    jobTitle: 'Procurement Manager',
    address: 'T. Nagar, Chennai',
    country: 'India',
    status: 'interested',
    buyerType: 'wholesale',
    source: 'IndiaMART',
    notes: 'Bulk requirement for 50 office notebooks and 40 fast chargers.',
  },
  {
    firstName: 'Meera',
    lastName: 'Patel',
    email: 'meera@pateltraders.in',
    phone: '+91 98404 44556',
    company: 'Patel Traders',
    jobTitle: 'Proprietor',
    address: 'Navrangpura, Ahmedabad',
    country: 'India',
    status: 'purchased',
    buyerType: 'wholesale',
    source: 'Referral',
    notes: 'Completed initial wholesale distributor order.',
  },
  {
    firstName: 'Rohan',
    lastName: 'Verma',
    email: 'rohan.verma@example.in',
    phone: '+91 98405 55667',
    address: 'Bandra West, Mumbai',
    country: 'India',
    status: 'purchased',
    buyerType: 'retail',
    source: 'Walk-in',
    notes: 'Purchased electronics accessories at counter.',
  },
  {
    firstName: 'Divya',
    lastName: 'Krishnan',
    email: 'divya.k@example.in',
    phone: '+91 98406 66778',
    address: 'RS Puram, Coimbatore',
    country: 'India',
    status: 'interested',
    buyerType: 'retail',
    source: 'Instagram',
    notes: 'Interested in gift hamper combos and ceramic mug sets.',
  },
  {
    firstName: 'Suresh',
    lastName: 'Menon',
    email: 'suresh.menon@example.in',
    phone: '+91 98407 77889',
    company: 'Menon Distributors',
    jobTitle: 'Partner',
    address: 'MG Road, Kochi',
    country: 'India',
    status: 'not interested',
    buyerType: 'wholesale',
    source: 'Cold Call',
    notes: 'Already stocked for current quarter; follow up next quarter.',
  },
];

export async function seedSampleData() {
  const AdminModel = model('Admin');
  const ProductCategoryModel = model('ProductCategory');
  const ProductModel = model('Product');
  const InventoryStockModel = model('InventoryStock');
  const LeadModel = model('Lead');

  const owner = await AdminModel.findOne({ removed: false }).exec();
  const createdBy = owner?._id;
  const now = new Date();

  const categoryByName = new Map<string, any>();
  let categoriesCreated = 0;

  for (const cat of SAMPLE_CATEGORIES) {
    let existing = await ProductCategoryModel.findOne({ name: cat.name, removed: false }).exec();
    if (!existing) {
      existing = await new ProductCategoryModel({
        name: cat.name,
        description: cat.description,
        enabled: true,
        removed: false,
        createdBy,
        created: now,
        updated: now,
      }).save();
      categoriesCreated += 1;
    }
    categoryByName.set(cat.name, existing);
  }

  let productsCreated = 0;
  for (const prod of SAMPLE_PRODUCTS) {
    let existing = await ProductModel.findOne({ sku: prod.sku, removed: false }).exec();
    if (!existing) {
      const cat = categoryByName.get(prod.categoryName);
      existing = await new ProductModel({
        name: prod.name,
        sku: prod.sku,
        description: prod.description,
        category: cat?._id,
        price: prod.price,
        costPrice: prod.costPrice,
        stockQuantity: prod.stockQuantity,
        minStock: prod.minStock,
        unit: prod.unit,
        taxRate: prod.taxRate,
        trackStock: true,
        allowBackorder: false,
        station: prod.station,
        prepTime: prod.prepTime || 0,
        enabled: true,
        removed: false,
        createdBy,
        created: now,
        updated: now,
      }).save();

      if (prod.stockQuantity > 0) {
        await new InventoryStockModel({
          product: existing._id,
          type: 'in',
          quantity: prod.stockQuantity,
          unitCost: prod.costPrice,
          costTotal: Number((prod.costPrice * prod.stockQuantity).toFixed(2)),
          reference: prod.sku,
          referenceModel: 'Product',
          notes: `Opening stock for ${prod.name}`,
          createdBy,
          created: now,
          updated: now,
        }).save();
      }
      productsCreated += 1;
    }
  }

  let leadsCreated = 0;
  for (const sampleLead of SAMPLE_LEADS) {
    const existing = await LeadModel.findOne({ email: sampleLead.email, removed: false }).exec();
    if (!existing) {
      const leadDoc = await new LeadModel({
        ...sampleLead,
        enabled: true,
        removed: false,
        createdBy,
        created: now,
        updated: now,
      }).save();
      await syncLeadCustomer(LeadModel, leadDoc);
      leadsCreated += 1;
    }
  }

  return { categoriesCreated, productsCreated, leadsCreated };
}

async function main() {
  if (!getDatabaseUrl()) {
    console.error('🚫 DATABASE_URL is not set.');
    process.exit(1);
  }
  try {
    await connectDatabase();
    const summary = await seedSampleData();
    console.log(
      `✅ Sample seed complete: ${summary.categoriesCreated} categories, ${summary.productsCreated} products, ${summary.leadsCreated} leads added.`
    );
    await disconnectDatabase();
    process.exit(0);
  } catch (error: unknown) {
    const err = error as { message?: string };
    console.error('🚫 Sample seed failed:', err?.message || error);
    await disconnectDatabase().catch(() => {});
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

export {};
