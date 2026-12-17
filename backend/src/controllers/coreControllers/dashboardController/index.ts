const { getPool } = require('@/config/database');
const { model } = require('@/db/pgOrm');

const InvoiceModel = model('Invoice');
const PaymentModel = model('Payment');
const ProductModel = model('Product');
const ClientModel = model('Client');
const SalesOrderModel = model('SalesOrder');
const QuoteModel = model('Quote');

import type { Request, Response } from 'express';

const dashboardController = {
  // Get overview statistics
  getOverview: async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      const startOfWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const startOfYear = new Date(now.getFullYear(), 0, 1);

      const revSql = `
        SELECT COALESCE(SUM((data->>'total')::numeric), 0)::float AS total, COUNT(*)::int AS count
        FROM invoices
        WHERE removed = FALSE
          AND created >= $1::timestamptz
          AND COALESCE(data->>'status', '') NOT IN ('draft', 'cancelled', 'refunded')
      `;

      const [
        invoicesThisMonthRes,
        invoicesLastMonthRes,
        invoicesThisWeekRes,
        invoicesThisYearRes,
        outstandingRes,
        overdueRes,
        lowStockRes,
        outOfStockRes,
        totalProducts,
        totalCustomers,
        newCustomersThisMonth,
        totalSalesOrders,
        pendingSalesOrders,
        totalQuotes,
        pendingQuotes,
        recentInvoices,
        recentPayments,
      ] = await Promise.all([
        pool.query(revSql, [startOfMonth.toISOString()]),
        pool.query(
          `SELECT COALESCE(SUM((data->>'total')::numeric), 0)::float AS total, COUNT(*)::int AS count
           FROM invoices
           WHERE removed = FALSE
             AND created >= $1::timestamptz AND created <= $2::timestamptz
             AND COALESCE(data->>'status', '') NOT IN ('draft', 'cancelled', 'refunded')`,
          [startOfLastMonth.toISOString(), endOfLastMonth.toISOString()]
        ),
        pool.query(revSql, [startOfWeek.toISOString()]),
        pool.query(revSql, [startOfYear.toISOString()]),
        pool.query(
          `SELECT COALESCE(SUM(COALESCE((data->>'total')::numeric, 0) - COALESCE((data->>'credit')::numeric, 0)), 0)::float AS total,
                  COUNT(*)::int AS count
           FROM invoices
           WHERE removed = FALSE AND data->>'paymentStatus' IN ('unpaid', 'partially')`
        ),
        pool.query(
          `SELECT COALESCE(SUM(COALESCE((data->>'total')::numeric, 0) - COALESCE((data->>'credit')::numeric, 0)), 0)::float AS total,
                  COUNT(*)::int AS count
           FROM invoices
           WHERE removed = FALSE
             AND data->>'paymentStatus' IN ('unpaid', 'partially')
             AND (data->>'expiredDate')::timestamptz < $1::timestamptz`,
          [now.toISOString()]
        ),
        pool.query(
          `SELECT COUNT(*)::int AS total
           FROM products
           WHERE removed = FALSE
             AND COALESCE((data->>'enabled')::boolean, true) = TRUE
             AND COALESCE((data->>'trackStock')::boolean, true) = TRUE
             AND (COALESCE((data->>'stockQuantity')::numeric, 0) - COALESCE((data->>'reservedQuantity')::numeric, 0)) <= COALESCE((data->>'minStock')::numeric, 0)`
        ),
        pool.query(
          `SELECT COUNT(*)::int AS total
           FROM products
           WHERE removed = FALSE
             AND COALESCE((data->>'enabled')::boolean, true) = TRUE
             AND COALESCE((data->>'trackStock')::boolean, true) = TRUE
             AND (COALESCE((data->>'stockQuantity')::numeric, 0) - COALESCE((data->>'reservedQuantity')::numeric, 0)) = 0`
        ),
        ProductModel.countDocuments({ removed: false, enabled: true }),
        ClientModel.countDocuments({ removed: false }),
        ClientModel.countDocuments({ removed: false, created: { $gte: startOfMonth } }),
        SalesOrderModel.countDocuments({ removed: false }),
        SalesOrderModel.countDocuments({ removed: false, status: { $in: ['draft', 'pending'] } }),
        QuoteModel.countDocuments({ removed: false }),
        QuoteModel.countDocuments({ removed: false, status: { $in: ['draft', 'pending', 'sent'] } }),
        InvoiceModel.find({ removed: false })
          .sort({ created: -1 })
          .limit(5)
          .populate('client', 'name')
          .select('number total paymentStatus status created')
          .exec(),
        PaymentModel.find({ removed: false })
          .sort({ created: -1 })
          .limit(5)
          .populate('client', 'name')
          .select('number amount paymentMethod created')
          .exec(),
      ]);

      const invoicesThisMonth = invoicesThisMonthRes.rows[0] || { total: 0, count: 0 };
      const invoicesLastMonth = invoicesLastMonthRes.rows[0] || { total: 0, count: 0 };
      const invoicesThisWeek = invoicesThisWeekRes.rows[0] || { total: 0, count: 0 };
      const invoicesThisYear = invoicesThisYearRes.rows[0] || { total: 0, count: 0 };
      const outstanding = outstandingRes.rows[0] || { total: 0, count: 0 };
      const overdue = overdueRes.rows[0] || { total: 0, count: 0 };

      const currentMonthRevenue = Number(invoicesThisMonth.total || 0);
      const lastMonthRevenue = Number(invoicesLastMonth.total || 0);
      const revenueChange =
        lastMonthRevenue > 0
          ? (((currentMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100).toFixed(1)
          : currentMonthRevenue > 0
          ? 100
          : 0;

      return res.status(200).json({
        success: true,
        result: {
          revenue: {
            thisMonth: currentMonthRevenue,
            lastMonth: lastMonthRevenue,
            thisWeek: Number(invoicesThisWeek.total || 0),
            thisYear: Number(invoicesThisYear.total || 0),
            changePercent: Number(revenueChange),
          },
          invoices: {
            thisMonth: Number(invoicesThisMonth.count || 0),
            thisWeek: Number(invoicesThisWeek.count || 0),
          },
          outstanding: {
            amount: Number(outstanding.total || 0),
            count: Number(outstanding.count || 0),
          },
          overdue: {
            amount: Number(overdue.total || 0),
            count: Number(overdue.count || 0),
          },
          products: {
            total: totalProducts,
            lowStock: Number(lowStockRes.rows[0]?.total || 0),
            outOfStock: Number(outOfStockRes.rows[0]?.total || 0),
          },
          customers: {
            total: totalCustomers,
            newThisMonth: newCustomersThisMonth,
          },
          salesOrders: {
            total: totalSalesOrders,
            pending: pendingSalesOrders,
          },
          quotes: {
            total: totalQuotes,
            pending: pendingQuotes,
          },
          recentActivity: {
            invoices: recentInvoices,
            payments: recentPayments,
          },
        },
        message: 'Dashboard overview retrieved',
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to get dashboard overview',
      });
    }
  },

  // Get revenue chart data (last 12 months)
  getRevenueChart: async (req: Request, res: Response) => {
    try {
      const pool = getPool();
      const now = new Date();
      const months = 12;
      const labels: string[] = [];
      const data: number[] = [];

      for (let i = months - 1; i >= 0; i--) {
        const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const nextMonth = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const label = date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
        labels.push(label);

        const result = await pool.query(
          `SELECT COALESCE(SUM((data->>'total')::numeric), 0)::float AS total
           FROM invoices
           WHERE removed = FALSE
             AND created >= $1::timestamptz AND created < $2::timestamptz
             AND COALESCE(data->>'status', '') NOT IN ('draft', 'cancelled', 'refunded')`,
          [date.toISOString(), nextMonth.toISOString()]
        );
        data.push(Number(result.rows[0]?.total || 0));
      }

      return res.status(200).json({
        success: true,
        result: { labels, data },
        message: 'Revenue chart data retrieved',
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to get revenue chart',
      });
    }
  },

  // Get top selling products
  getTopProducts: async (req: Request, res: Response) => {
    try {
      const limit = parseInt(req.query.limit as string) || 10;
      const days = parseInt(req.query.days as string) || 30;
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const topProductsRes = await getPool().query(
        `WITH item_sales AS (
           SELECT
             item->>'product' AS product_id,
             (ARRAY_AGG(item->>'itemName'))[1] AS name,
             COALESCE(SUM((item->>'quantity')::numeric), 0)::float AS "totalQuantity",
             COALESCE(SUM((item->>'total')::numeric), 0)::float AS "totalRevenue",
             COUNT(*)::int AS "orderCount"
           FROM invoices i,
                LATERAL jsonb_array_elements(COALESCE(i.data->'items', '[]'::jsonb)) AS item
           WHERE i.removed = FALSE
             AND i.created >= $1::timestamptz
             AND COALESCE(i.data->>'status', '') NOT IN ('draft', 'cancelled', 'refunded')
             AND NULLIF(item->>'product', '') IS NOT NULL
           GROUP BY item->>'product'
           ORDER BY "totalQuantity" DESC
           LIMIT $2
         )
         SELECT
           s.product_id AS _id,
           s.name,
           s."totalQuantity",
           s."totalRevenue",
           s."orderCount",
           p.data->>'sku' AS sku,
           (p.data->>'stockQuantity')::float AS "stockQuantity",
           (COALESCE((p.data->>'stockQuantity')::numeric, 0) - COALESCE((p.data->>'reservedQuantity')::numeric, 0))::float AS "availableQuantity"
         FROM item_sales s
         LEFT JOIN products p ON p._id = s.product_id`,
        [startDate.toISOString(), limit]
      );

      return res.status(200).json({
        success: true,
        result: topProductsRes.rows,
        message: 'Top products retrieved',
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to get top products',
      });
    }
  },

  // Get low stock alerts
  getLowStockAlerts: async (req: Request, res: Response) => {
    try {
      const lowStockRes = await getPool().query(
        `SELECT
           p._id,
           p.data->>'name' AS name,
           p.data->>'sku' AS sku,
           COALESCE((p.data->>'stockQuantity')::numeric, 0)::float AS "stockQuantity",
           COALESCE((p.data->>'reservedQuantity')::numeric, 0)::float AS "reservedQuantity",
           (COALESCE((p.data->>'stockQuantity')::numeric, 0) - COALESCE((p.data->>'reservedQuantity')::numeric, 0))::float AS "availableQuantity",
           COALESCE((p.data->>'minStock')::numeric, 0)::float AS "minStock",
           p.data->>'unit' AS unit,
           COALESCE((p.data->>'price')::numeric, 0)::float AS price,
           COALESCE((p.data->>'costPrice')::numeric, 0)::float AS "costPrice",
           c.data->>'name' AS category
         FROM products p
         LEFT JOIN product_categories c ON c._id = p.data->>'category'
         WHERE p.removed = FALSE
           AND COALESCE((p.data->>'enabled')::boolean, true) = TRUE
           AND COALESCE((p.data->>'trackStock')::boolean, true) = TRUE
           AND (COALESCE((p.data->>'stockQuantity')::numeric, 0) - COALESCE((p.data->>'reservedQuantity')::numeric, 0)) <= COALESCE((p.data->>'minStock')::numeric, 0)
         ORDER BY "availableQuantity" ASC`
      );

      const lowStock = lowStockRes.rows;
      const outOfStock = lowStock.filter((p: any) => p.availableQuantity === 0);
      const critical = lowStock.filter(
        (p: any) => p.availableQuantity > 0 && p.availableQuantity <= p.minStock * 0.5
      );
      const warning = lowStock.filter(
        (p: any) => p.availableQuantity > p.minStock * 0.5 && p.availableQuantity <= p.minStock
      );

      return res.status(200).json({
        success: true,
        result: {
          summary: {
            total: lowStock.length,
            outOfStock: outOfStock.length,
            critical: critical.length,
            warning: warning.length,
          },
          outOfStock,
          critical,
          warning,
        },
        message: 'Low stock alerts retrieved',
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to get low stock alerts',
      });
    }
  },

  // Get inventory valuation
  getInventoryValuation: async (req: Request, res: Response) => {
    try {
      const products = await ProductModel.find({
        removed: false,
        enabled: true,
        trackStock: true,
      })
        .select('name sku stockQuantity costPrice price category')
        .populate('category', 'name')
        .exec();

      let totalCostValue = 0;
      let totalRetailValue = 0;
      const byCategory: Record<string, { costValue: number; retailValue: number; count: number }> = {};

      for (const product of products) {
        const costValue = (product.stockQuantity || 0) * (product.costPrice || 0);
        const retailValue = (product.stockQuantity || 0) * (product.price || 0);
        totalCostValue += costValue;
        totalRetailValue += retailValue;

        const catName = product.category?.name || 'Uncategorised';
        if (!byCategory[catName]) {
          byCategory[catName] = { costValue: 0, retailValue: 0, count: 0 };
        }
        byCategory[catName].costValue += costValue;
        byCategory[catName].retailValue += retailValue;
        byCategory[catName].count += 1;
      }

      return res.status(200).json({
        success: true,
        result: {
          summary: {
            totalProducts: products.length,
            totalCostValue,
            totalRetailValue,
            potentialProfit: totalRetailValue - totalCostValue,
            marginPercent:
              totalRetailValue > 0
                ? (((totalRetailValue - totalCostValue) / totalRetailValue) * 100).toFixed(1)
                : 0,
          },
          byCategory,
          products: products.map((p: any) => ({
            _id: p._id,
            name: p.name,
            sku: p.sku,
            stockQuantity: p.stockQuantity,
            costPrice: p.costPrice,
            price: p.price,
            costValue: (p.stockQuantity || 0) * (p.costPrice || 0),
            retailValue: (p.stockQuantity || 0) * (p.price || 0),
            category: p.category?.name || 'Uncategorised',
          })),
        },
        message: 'Inventory valuation retrieved',
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to get inventory valuation',
      });
    }
  },

  // Get payment methods breakdown
  getPaymentBreakdown: async (req: Request, res: Response) => {
    try {
      const days = parseInt(req.query.days as string) || 30;
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const paymentsRes = await getPool().query(
        `SELECT
           data->>'paymentMethod' AS _id,
           COALESCE(SUM((data->>'amount')::numeric), 0)::float AS total,
           COUNT(*)::int AS count
         FROM payments
         WHERE removed = FALSE AND created >= $1::timestamptz
         GROUP BY data->>'paymentMethod'
         ORDER BY total DESC`,
        [startDate.toISOString()]
      );

      const payments = paymentsRes.rows;
      const total = payments.reduce((sum: number, p: any) => sum + Number(p.total || 0), 0);

      return res.status(200).json({
        success: true,
        result: {
          total,
          breakdown: payments.map((p: any) => ({
            method: p._id || 'Unknown',
            amount: Number(p.total || 0),
            count: Number(p.count || 0),
            percentage: total > 0 ? ((Number(p.total || 0) / total) * 100).toFixed(1) : 0,
          })),
        },
        message: 'Payment breakdown retrieved',
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to get payment breakdown',
      });
    }
  },

  // Get customer leaderboard
  getTopCustomers: async (req: Request, res: Response) => {
    try {
      const limit = parseInt(req.query.limit as string) || 10;
      const days = parseInt(req.query.days as string) || 365;
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const topCustomersRes = await getPool().query(
        `SELECT
           i.data->>'client' AS _id,
           c.data->>'name' AS name,
           c.data->>'email' AS email,
           c.data->>'phone' AS phone,
           COALESCE(SUM((i.data->>'total')::numeric), 0)::float AS "totalSpent",
           COUNT(*)::int AS "orderCount",
           MAX(i.created) AS "lastOrder"
         FROM invoices i
         LEFT JOIN clients c ON c._id = i.data->>'client'
         WHERE i.removed = FALSE
           AND i.created >= $1::timestamptz
           AND COALESCE(i.data->>'status', '') NOT IN ('draft', 'cancelled', 'refunded')
         GROUP BY i.data->>'client', c.data->>'name', c.data->>'email', c.data->>'phone'
         ORDER BY "totalSpent" DESC
         LIMIT $2`,
        [startDate.toISOString(), limit]
      );

      return res.status(200).json({
        success: true,
        result: topCustomersRes.rows,
        message: 'Top customers retrieved',
      });
    } catch (error: unknown) {
      const err = error as { message?: string };
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to get top customers',
      });
    }
  },
};

module.exports = dashboardController;

export {};
