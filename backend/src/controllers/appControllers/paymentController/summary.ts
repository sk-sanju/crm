const { getPool } = require('@/config/database');
const { loadSettings } = require('@/middlewares/settings');

import type { Request, Response } from 'express';

const summary = async (req: Request, res: Response) => {
  let defaultType = 'month';
  const type = req.query.type as string | undefined;

  await loadSettings();

  if (type) {
    if (['week', 'month', 'year'].includes(type)) {
      defaultType = type;
    } else {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Invalid type',
      });
    }
  }

  const queryRes = await getPool().query(
    `SELECT COUNT(*)::int AS count, COALESCE(SUM((data->>'amount')::numeric), 0)::float AS total
     FROM payments WHERE removed = FALSE`
  );

  const row = queryRes.rows[0];
  const result = row && Number(row.count) > 0 ? { count: Number(row.count), total: Number(row.total) } : { count: 0, total: 0 };

  return res.status(200).json({
    success: true,
    result,
    message: `Successfully fetched the summary of payment invoices for the last ${defaultType}`,
  });
};

module.exports = summary;

export {};
