import { describe, expect, it } from 'vitest';

import {
  buildCartItemKey,
  cartQuantityForProduct,
  computeTotals,
  formatMoney,
  formatPosDateTime,
  isOutOfStock,
  maxOrderableQuantity,
  resolvePosCurrency,
} from '../src/pages/POS/utils';

describe('POS Indian formatting and currency utilities', () => {
  it('resolves INR when money settings use INR or ₹ symbol, overriding legacy USD default', () => {
    expect(resolvePosCurrency('USD', { default_currency_code: 'INR', currency_symbol: '₹' })).toBe('INR');
    expect(resolvePosCurrency('USD', { default_currency_code: 'USD', currency_symbol: '₹' })).toBe('INR');
    expect(resolvePosCurrency('USD', undefined)).toBe('INR');
    expect(resolvePosCurrency(undefined, undefined)).toBe('INR');
  });

  it('respects explicit non-USD currency from settings or POS config', () => {
    expect(resolvePosCurrency('USD', { default_currency_code: 'GBP' })).toBe('GBP');
    expect(resolvePosCurrency('EUR', { default_currency_code: 'USD' })).toBe('EUR');
  });

  it('formats INR amounts using Indian numbering and rupee symbol', () => {
    expect(formatMoney(0)).toBe('₹0.00');
    expect(formatMoney(1, 'INR')).toBe('₹1.00');
    expect(formatMoney(123456.5, 'INR')).toBe('₹1,23,456.50');
  });

  it('formats POS timestamps in DD/MM/YYYY Indian format with uppercase AM/PM', () => {
    expect(formatPosDateTime('2026-12-17T17:28:29')).toBe('17/12/2026, 5:28:29 PM');
    expect(formatPosDateTime('invalid-date')).toBe('—');
  });

  it('respects trackStock & allowBackorder when checking availability', () => {
    expect(isOutOfStock({ trackStock: true, allowBackorder: false, availableQuantity: 0 })).toBe(true);
    expect(isOutOfStock({ trackStock: true, allowBackorder: true, availableQuantity: 0 })).toBe(false);
    expect(isOutOfStock({ trackStock: false, allowBackorder: false, availableQuantity: 0 })).toBe(false);
    expect(maxOrderableQuantity({ trackStock: true, allowBackorder: false, availableQuantity: 4 })).toBe(4);
    expect(maxOrderableQuantity({ trackStock: true, allowBackorder: true, availableQuantity: 0 })).toBe(Infinity);
  });

  it('builds note-aware keys and sums quantities across modifier lines for stock checks', () => {
    const k1 = buildCartItemKey('p1', [{ group: 'Size', option: 'Small', priceDelta: 0 }], 'No ice');
    const k2 = buildCartItemKey('p1', [{ group: 'Size', option: 'Small', priceDelta: 0 }], 'Extra hot');
    expect(k1).not.toBe(k2);

    const cart = [
      { key: k1, product: { _id: 'p1', name: 'Latte', price: 100 }, quantity: 2, modifiers: [], unitPrice: 100 },
      { key: k2, product: { _id: 'p1', name: 'Latte', price: 100 }, quantity: 3, modifiers: [], unitPrice: 100 },
    ];
    expect(cartQuantityForProduct(cart, 'p1')).toBe(5);
    expect(cartQuantityForProduct(cart, 'p1', k1)).toBe(3);
  });

  it('computes totals accurately with uniform fallback tax and mixed product-level GST slabs', () => {
    const item5Pct = {
      key: 'a',
      product: { _id: 'a', name: 'Coffee', price: 100, taxRate: 5 },
      quantity: 1,
      modifiers: [],
      unitPrice: 100,
    };
    const item18Pct = {
      key: 'b',
      product: { _id: 'b', name: 'Syrup', price: 100, taxRate: 18 },
      quantity: 1,
      modifiers: [],
      unitPrice: 100,
    };
    const mixed = computeTotals([item5Pct, item18Pct], { taxRate: 10, discount: 20, tip: 10 });
    expect(mixed.subTotal).toBe(200);
    expect(mixed.tax).toBe(23);
    expect(mixed.discount).toBe(20);
    expect(mixed.tip).toBe(10);
    expect(mixed.total).toBe(213);

    const flat = computeTotals([item5Pct, item18Pct], { taxRate: 10, useProductTax: false });
    expect(flat.tax).toBe(20);
    expect(flat.total).toBe(220);
  });
});
