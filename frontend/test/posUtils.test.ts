import { describe, expect, it } from 'vitest';

import { formatMoney, formatPosDateTime, resolvePosCurrency } from '../src/pages/POS/utils';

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
});
