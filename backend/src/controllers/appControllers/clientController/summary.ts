const moment = require('moment');
const { getPool } = require('@/config/database');

import type { Request, Response } from 'express';

const summary = async (_Model: any, req: Request, res: Response) => {
  let defaultType = 'month';
  const type = req.query.type as string | undefined;

  if (type && ['week', 'month', 'year'].includes(type)) {
    defaultType = type;
  } else if (type) {
    return res.status(400).json({
      success: false,
      result: null,
      message: 'Invalid type',
    });
  }

  const currentDate = moment();
  const startDate = currentDate.clone().startOf(defaultType).toDate().toISOString();
  const endDate = currentDate.clone().endOf(defaultType).toDate().toISOString();

  const pool = getPool();
  const [totalRes, newRes, activeRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS count FROM clients WHERE removed = FALSE AND COALESCE((data->>'enabled')::boolean, true) = TRUE`
    ),
    pool.query(
      `SELECT COUNT(*)::int AS count FROM clients WHERE removed = FALSE AND COALESCE((data->>'enabled')::boolean, true) = TRUE AND created >= $1::timestamptz AND created <= $2::timestamptz`,
      [startDate, endDate]
    ),
    pool.query(
      `SELECT COUNT(DISTINCT c._id)::int AS count
       FROM clients c
       INNER JOIN invoices i ON i.data->>'client' = c._id AND i.removed = FALSE
       WHERE c.removed = FALSE`
    ),
  ]);

  const totalClients = Number(totalRes.rows[0]?.count || 0);
  const totalNewClients = Number(newRes.rows[0]?.count || 0);
  const activeClients = Number(activeRes.rows[0]?.count || 0);

  const totalActiveClientsPercentage = totalClients > 0 ? (activeClients / totalClients) * 100 : 0;
  const totalNewClientsPercentage = totalClients > 0 ? (totalNewClients / totalClients) * 100 : 0;

  return res.status(200).json({
    success: true,
    result: {
      new: Math.round(totalNewClientsPercentage),
      active: Math.round(totalActiveClientsPercentage),
    },
    message: 'Successfully get summary of new clients',
  });
};

module.exports = summary;

export {};
