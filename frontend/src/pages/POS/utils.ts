import type { CartItem, CartModifier, PosProduct } from './types';

export interface PosMoneySettings {
  default_currency_code?: string;
  currency_symbol?: string;
}

export function resolvePosCurrency(posCurrency?: string, moneyFormat?: PosMoneySettings | null): string {
  const settingsCode =
    typeof moneyFormat?.default_currency_code === 'string' &&
    moneyFormat.default_currency_code.trim() &&
    moneyFormat.default_currency_code !== 'NA'
      ? moneyFormat.default_currency_code.trim().toUpperCase()
      : '';

  if (moneyFormat?.currency_symbol === '₹' || settingsCode === 'INR') {
    return 'INR';
  }
  if (settingsCode && settingsCode !== 'USD') {
    return settingsCode;
  }

  const cleanPosCurrency = typeof posCurrency === 'string' ? posCurrency.trim().toUpperCase() : '';
  if (cleanPosCurrency && cleanPosCurrency !== 'USD') {
    return cleanPosCurrency;
  }

  return 'INR';
}

export function formatMoney(amount: number, currency = 'INR'): string {
  const code = (currency || 'INR').trim().toUpperCase();
  const locale = code === 'INR' ? 'en-IN' : 'en-GB';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(amount) || 0);
  } catch {
    return `${(Number(amount) || 0).toFixed(2)} ${code}`;
  }
}

export function formatPosDateTime(value?: string | number | Date): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '—';
  return date
    .toLocaleString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
    .replace(/\b(am|pm)\b/i, (meridiem) => meridiem.toUpperCase());
}

export function round2(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function modifiersTotal(modifiers: CartModifier[]): number {
  return modifiers.reduce((sum, modifier) => sum + (Number(modifier.priceDelta) || 0), 0);
}

export function modifierKey(modifiers: CartModifier[]): string {
  return modifiers
    .map((m) => `${m.group}:${m.option}`)
    .sort()
    .join('|');
}

export function sameModifiers(a: CartModifier[], b: CartModifier[]): boolean {
  return modifierKey(a) === modifierKey(b);
}

export function isOutOfStock(
  product: Pick<PosProduct, 'trackStock' | 'allowBackorder' | 'availableQuantity'>
): boolean {
  return Boolean(product.trackStock) && !product.allowBackorder && Number(product.availableQuantity) <= 0;
}

export function maxOrderableQuantity(
  product: Pick<PosProduct, 'trackStock' | 'allowBackorder' | 'availableQuantity'>
): number {
  if (!product.trackStock || product.allowBackorder) return Number.POSITIVE_INFINITY;
  return Math.max(0, Number(product.availableQuantity) || 0);
}

export function cartQuantityForProduct(
  cart: CartItem[],
  productId: string,
  excludeKey?: string
): number {
  return cart.reduce((sum, item) => {
    if (excludeKey && item.key === excludeKey) return sum;
    return item.product._id === productId ? sum + item.quantity : sum;
  }, 0);
}

export function buildCartItemKey(
  productId: string,
  modifiers: CartModifier[],
  note?: string
): string {
  const normalizedNote = (note || '').trim().toLowerCase();
  return `${productId}::${modifierKey(modifiers)}::${normalizedNote}`;
}

export function cartSubtotal(cart: CartItem[]): number {
  return round2(cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
}

export function cartCount(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

export interface CartTotals {
  subTotal: number;
  tax: number;
  serviceCharge: number;
  discount: number;
  tip: number;
  total: number;
}

export function computeTotals(
  cart: CartItem[],
  options: {
    taxRate?: number;
    serviceChargeRate?: number;
    discount?: number;
    tip?: number;
    useProductTax?: boolean;
  }
): CartTotals {
  const subTotal = cartSubtotal(cart);
  const fallbackTaxRate = Math.max(0, Number(options.taxRate) || 0);
  const useProductTax = options.useProductTax !== false;
  const hasMixedRates =
    useProductTax &&
    cart.some((item) => item.product.taxRate !== undefined && Number(item.product.taxRate) !== fallbackTaxRate);

  const tax = hasMixedRates
    ? round2(
        cart.reduce((sum, item) => {
          const lineTotal = round2(item.unitPrice * item.quantity);
          const rate = item.product.taxRate !== undefined ? Number(item.product.taxRate) || 0 : fallbackTaxRate;
          return sum + round2((lineTotal * rate) / 100);
        }, 0)
      )
    : round2((subTotal * fallbackTaxRate) / 100);

  const serviceRate = Math.max(0, Number(options.serviceChargeRate) || 0);
  const serviceCharge = round2((subTotal * serviceRate) / 100);
  const discount = round2(Math.min(Math.max(0, Number(options.discount) || 0), subTotal));
  const tip = round2(Math.max(0, Number(options.tip) || 0));
  const total = Math.max(0, round2(subTotal + tax + serviceCharge - discount + tip));
  return { subTotal, tax, serviceCharge, discount, tip, total };
}

export function modifierSummary(item: CartItem): string {
  return item.modifiers.map((m) => `${m.group}: ${m.option}`).join(' · ');
}

export function orderTypeLabel(type: string): string {
  switch (type) {
    case 'dine_in':
      return 'Dine-in';
    case 'takeaway':
      return 'Takeaway';
    case 'delivery':
      return 'Delivery';
    default:
      return type;
  }
}
