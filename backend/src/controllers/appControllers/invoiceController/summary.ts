const moment = require('moment');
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

  const statuses = ['draft', 'pending', 'overdue', 'paid', 'unpaid', 'partially'];
  const pool = getPool();

  const [totalsRes, statusRes, paymentStatusRes, overdueRes, unpaidRes] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM((data->>'total')::numeric), 0)::float AS total, COUNT(*)::int AS count
       FROM invoices WHERE removed = FALSE`
    ),
    pool.query(
      `SELECT data->>'status' AS status, COUNT(*)::int AS count
       FROM invoices WHERE removed = FALSE GROUP BY data->>'status'`
    ),
    pool.query(
      `SELECT data->>'paymentStatus' AS status, COUNT(*)::int AS count
       FROM invoices WHERE removed = FALSE GROUP BY data->>'paymentStatus'`
    ),
    pool.query(
      `SELECT data->>'status' AS status, COUNT(*)::int AS count
       FROM invoices
       WHERE removed = FALSE AND (data->>'expiredDate')::timestamptz < NOW()
       GROUP BY data->>'status'`
    ),
    pool.query(
      `SELECT COALESCE(SUM(COALESCE((data->>'total')::numeric, 0) - COALESCE((data->>'credit')::numeric, 0)), 0)::float AS total_amount
       FROM invoices
       WHERE removed = FALSE AND data->>'paymentStatus' IN ('unpaid', 'partially')`
    ),
  ]);

  const totalCount = Number(totalsRes.rows[0]?.count || 0);
  const totalAmount = totalCount > 0 ? Number(totalsRes.rows[0]?.total || 0) : undefined;
  const pct = (c: number) => (totalCount > 0 ? Math.round((c / totalCount) * 100) : 0);

  const statusResultMap = statusRes.rows.map((item: { status: string; count: number }) => ({
    status: item.status,
    count: Number(item.count),
    percentage: pct(Number(item.count)),
  }));

  const paymentStatusResultMap = paymentStatusRes.rows.map((item: { status: string; count: number }) => ({
    status: item.status,
    count: Number(item.count),
    percentage: pct(Number(item.count)),
  }));

  const overdueResultMap = overdueRes.rows.map((item: { status: string; count: number }) => ({
    status: 'overdue',
    count: Number(item.count),
    percentage: pct(Number(item.count)),
  }));

  const result: Array<Record<string, unknown>> = [];
  statuses.forEach((status) => {
    const found = [...paymentStatusResultMap, ...statusResultMap, ...overdueResultMap].find(
      (item) => item.status === status
    );
    if (found) {
      result.push(found);
    }
  });

  const finalResult = {
    total: totalAmount,
    total_undue: Number(unpaidRes.rows[0]?.total_amount || 0),
    type,
    performance: result,
  };

  return res.status(200).json({
    success: true,
    result: finalResult,
    message: `Successfully found all invoices for the last ${defaultType}`,
  });
};

module.exports = summary;

export {};
