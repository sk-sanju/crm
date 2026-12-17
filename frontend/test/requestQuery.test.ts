import { describe, expect, it } from 'vitest';

import { buildQueryString } from '../src/request/request';

describe('buildQueryString', () => {
  it('encodes special characters and omits undefined or null values', () => {
    const query = buildQueryString({
      q: 'Acme & Sons (USA)+1',
      fields: 'name,sku',
      skip: undefined,
      empty: null,
    });

    expect(query).toBe('?q=Acme%20%26%20Sons%20(USA)%2B1&fields=name%2Csku');
  });

  it('returns empty string when options are empty', () => {
    expect(buildQueryString({})).toBe('');
  });
});
