const { getPool } = require('@/config/database');

import type { Request, Response } from 'express';

const summary = async (_Model: any, _req: Request, res: Response) => {
  const queryRes = await getPool().query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE COALESCE((data->>'stockQuantity')::numeric, 0) <= COALESCE((data->>'minStock')::numeric, 0))::int AS low_stock,
       COUNT(*) FILTER (WHERE COALESCE((data->>'stockQuantity')::numeric, 0) = 0)::int AS out_of_stock,
       COALESCE(SUM(COALESCE((data->>'stockQuantity')::numeric, 0)), 0)::float AS total_stock_quantity,
       COALESCE(SUM(COALESCE((data->>'reservedQuantity')::numeric, 0)), 0)::float AS total_reserved_quantity,
       COALESCE(SUM(COALESCE((data->>'stockQuantity')::numeric, 0) * COALESCE((data->>'costPrice')::numeric, 0)), 0)::float AS total_stock_value,
       COUNT(*) FILTER (WHERE COALESCE((data->>'trackStock')::boolean, true) = TRUE)::int AS track_stock_count
     FROM products
     WHERE removed = FALSE`
  );

  const row = queryRes.rows[0] || {};
  const totalStockQuantity = Number(row.total_stock_quantity || 0);
  const totalReservedQuantity = Number(row.total_reserved_quantity || 0);

  return res.status(200).json({
    success: true,
    result: {
      total: Number(row.total || 0),
      lowStock: Number(row.low_stock || 0),
      outOfStock: Number(row.out_of_stock || 0),
      totalStockQuantity,
      totalReservedQuantity,
      totalAvailableQuantity: totalStockQuantity - totalReservedQuantity,
      totalStockValue: Number(row.total_stock_value || 0),
      trackStockCount: Number(row.track_stock_count || 0),
    },
    message: 'Successfully get product summary',
  });
};

module.exports = summary;

export {};
