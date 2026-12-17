import type { Request } from 'express';

/**
 * Extracts and validates `filter` / `equal` query parameters while rejecting
 * nested query-operator objects.
 */
export function parseFilterQuery(req: Request): {
  condition: Record<string, unknown>;
  error?: string;
} {
  const filter = req.query.filter as string | undefined;
  const equal = req.query.equal;

  if (filter && equal !== undefined) {
    if (typeof equal === 'object') {
      return { condition: {}, error: 'Invalid filter value' };
    }
    return { condition: { [filter]: equal } };
  }

  return { condition: {} };
}
