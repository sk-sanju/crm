import { describe, expect, it } from 'vitest';

import useLanguage from '../src/locale/useLanguage';

describe('useLanguage Indian English localization', () => {
  it('returns updated Indian English terms from the translation dictionary', () => {
    const translate = useLanguage();

    expect(translate('quotes')).toBe('Quotations');
    expect(translate('quote')).toBe('Quotation');
    expect(translate('payments_mode')).toBe('Payment Modes');
    expect(translate('products_category')).toBe('Product Categories');
    expect(translate('company_cell')).toBe('Company Mobile');
    expect(translate('company_vat_number')).toBe('Company GSTIN / VAT Number');
    expect(translate('company_tax_number')).toBe('Company PAN / Tax Number');
    expect(translate('company_reg_number')).toBe('Company CIN / Reg. Number');
    expect(translate('Cent precision')).toBe('Paise Precision');
    expect(translate('canceled')).toBe('Cancelled');
    expect(translate('color')).toBe('Colour');
    expect(translate('organization')).toBe('Organisation');
    expect(translate('initialize')).toBe('Initialise');
    expect(translate('uncategorized')).toBe('Uncategorised');
    expect(translate('Sub Total')).toBe('Subtotal');
    expect(translate('SubTotal')).toBe('Subtotal');
    expect(translate('Expire Date')).toBe('Expiry Date');
    expect(translate('expired Date')).toBe('Expiry Date');
    expect(translate('search')).toBe('Search');
  });

  it('handles punctuation safely on unmapped keys', () => {
    const translate = useLanguage();
    expect(translate('Tax Settings')).toBe('Tax Settings');
    expect(translate('Please select a file to upload.')).toBe('Please Select A File To Upload.');
  });
});
