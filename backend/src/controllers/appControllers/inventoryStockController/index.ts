const { getPool } = require('@/config/database');
const { model } = require('@/db/pgOrm');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

const ProductModel = model('Product');
const stockService = require('@/services/stockService');

const SAFE_FIELD = /^[a-zA-Z0-9_]+$/;

function modelController() {
  const Model = model('InventoryStock');
  const methods = createCRUDController('InventoryStock');

  methods.create = async (req: Request, res: Response) => {
    const { product, type, quantity, reference, referenceModel, notes, unitCost } = req.body;
    const productId = typeof product === 'object' && product ? product._id : product;

    if (!productId) {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Product is required',
      });
    }

    try {
      const result = await stockService.adjustStock({
        productId,
        type,
        quantity,
        reference,
        referenceModel,
        notes,
        createdBy: (req as AuthenticatedRequest).admin?._id,
        unitCost,
      });

      return res.status(200).json({
        success: true,
        result,
        message: 'Inventory stock adjusted successfully',
      });
    } catch (error: unknown) {
      const err = error as { code?: string; message?: string };
      if (err?.code === 'INSUFFICIENT_STOCK') {
        return res.status(400).json({
          success: false,
          result: null,
          message: err?.message,
        });
      }
      if (err?.code === 'PRODUCT_NOT_FOUND' || err?.code === 'INVALID_TYPE' || err?.code === 'INVALID_QUANTITY') {
        return res.status(400).json({
          success: false,
          result: null,
          message: err?.message,
        });
      }
      return res.status(500).json({
        success: false,
        result: null,
        message: err?.message || 'Failed to adjust inventory stock',
      });
    }
  };

  methods.list = async (req: Request, res: Response) => {
    const query = req.query as unknown as Record<string, string>;
    const page = Number(query.page) || 1;
    const limit = parseInt(query.items ?? '10', 10) || 10;
    const skip = (page - 1) * limit;

    const sortBy = query.sortBy || 'created';
    const sortValue = Number(query.sortValue) || -1;
    const filter = query.filter;
    const equal = query.equal;
    const q = query.q;
    const fieldsArray = query.fields ? query.fields.split(',') : [];

    const searchByProduct =
      Boolean(q) &&
      (fieldsArray.includes('product.name') || fieldsArray.includes('product.sku') || fieldsArray.length === 0);

    if (searchByProduct && q) {
      const pool = getPool();
      const params: any[] = [];
      const whereParts: string[] = ['s.removed = FALSE'];

      if (filter && equal !== undefined && SAFE_FIELD.test(filter)) {
        params.push(String(equal));
        whereParts.push(`s.data->>'${filter}' = $${params.length}`);
      }

      const orParts: string[] = [];
      params.push(`%${q}%`);
      const qParam = `$${params.length}`;
      orParts.push(`COALESCE(p.data->>'name', '') ILIKE ${qParam}`);
      orParts.push(`COALESCE(p.data->>'sku', '') ILIKE ${qParam}`);

      for (const field of fieldsArray) {
        if (field === 'product.name' || field === 'product.sku') continue;
        if (SAFE_FIELD.test(field)) {
          orParts.push(`COALESCE(s.data->>'${field}', '') ILIKE ${qParam}`);
        }
      }
      whereParts.push(`(${orParts.join(' OR ')})`);
      const whereSql = whereParts.join(' AND ');

      const dir = sortValue >= 0 ? 'ASC' : 'DESC';
      let orderCol = `s.created ${dir}`;
      if (sortBy === '_id') orderCol = `s._id ${dir}`;
      else if (sortBy !== 'created' && SAFE_FIELD.test(sortBy)) {
        orderCol = `s.data->>'${sortBy}' ${dir} NULLS LAST`;
      }

      const countSql = `
        SELECT COUNT(*)::int AS count
        FROM inventory_stocks s
        LEFT JOIN products p ON p._id = s.data->>'product'
        WHERE ${whereSql}
      `;
      const dataSql = `
        SELECT s._id, s.removed, s.created, s.updated, s.data,
               p._id AS p_id, p.removed AS p_removed, p.created AS p_created, p.updated AS p_updated, p.data AS p_data
        FROM inventory_stocks s
        LEFT JOIN products p ON p._id = s.data->>'product'
        WHERE ${whereSql}
        ORDER BY ${orderCol}
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `;

      const [dataRes, countRes] = await Promise.all([
        pool.query(dataSql, [...params, limit, skip]),
        pool.query(countSql, params),
      ]);

      const result = dataRes.rows.map((row: any) => {
        const doc = Model._fromRow(row, false);
        if (row.p_id) {
          doc.product = ProductModel._fromRow(
            {
              _id: row.p_id,
              removed: row.p_removed,
              created: row.p_created,
              updated: row.p_updated,
              data: row.p_data,
            },
            false
          );
        }
        return doc;
      });

      const count = Number(countRes.rows[0]?.count || 0);
      const pages = Math.ceil(count / limit);
      const pagination = { page, pages, count };

      if (count > 0) {
        return res.status(200).json({
          success: true,
          result,
          pagination,
          message: 'Successfully found all documents',
        });
      }
      return res.status(203).json({
        success: true,
        result: [],
        pagination,
        message: 'Collection is Empty',
      });
    }

    let filterCondition: Record<string, unknown> = {};
    if (filter && equal !== undefined) {
      filterCondition = { [filter]: equal };
    }

    const fields: any = fieldsArray.length === 0 ? {} : { $or: [] };
    for (const field of fieldsArray) {
      fields.$or.push({ [field]: { $regex: new RegExp(String(query.q ?? ''), 'i') } });
    }

    const resultsPromise = Model.find({
      removed: false,
      ...filterCondition,
      ...fields,
    })
      .skip(skip)
      .limit(limit)
      .sort({ [sortBy]: sortValue })
      .populate('product', 'name sku stockQuantity minStock')
      .exec();

    const countPromise = Model.countDocuments({
      removed: false,
      ...filterCondition,
      ...fields,
    });

    const [result, count] = await Promise.all([resultsPromise, countPromise]);
    const pages = Math.ceil(count / limit);
    const pagination = { page, pages, count };

    if (count > 0) {
      return res.status(200).json({
        success: true,
        result,
        pagination,
        message: 'Successfully found all documents',
      });
    }
    return res.status(203).json({
      success: true,
      result: [],
      pagination,
      message: 'Collection is Empty',
    });
  };

  methods.search = async (req: Request, res: Response) => {
    const query = req.query as unknown as Record<string, string>;
    const fieldsArray = query.fields ? query.fields.split(',') : ['name'];
    const q = query.q;

    if (!q || q.trim() === '') {
      return res.status(202).json({
        success: false,
        result: [],
        message: 'No document found by this request',
      });
    }

    const searchByProduct = fieldsArray.includes('product.name') || fieldsArray.includes('product.sku');

    if (searchByProduct) {
      const pool = getPool();
      const resRows = await pool.query(
        `SELECT s._id, s.removed, s.created, s.updated, s.data,
                p._id AS p_id, p.removed AS p_removed, p.created AS p_created, p.updated AS p_updated, p.data AS p_data
         FROM inventory_stocks s
         LEFT JOIN products p ON p._id = s.data->>'product'
         WHERE s.removed = FALSE
           AND (COALESCE(p.data->>'name', '') ILIKE $1 OR COALESCE(p.data->>'sku', '') ILIKE $1)
         LIMIT 20`,
        [`%${q}%`]
      );

      const results = resRows.rows.map((row: any) => {
        const doc = Model._fromRow(row, false);
        if (row.p_id) {
          doc.product = ProductModel._fromRow(
            {
              _id: row.p_id,
              removed: row.p_removed,
              created: row.p_created,
              updated: row.p_updated,
              data: row.p_data,
            },
            false
          );
        }
        return doc;
      });

      if (results.length >= 1) {
        return res.status(200).json({
          success: true,
          result: results,
          message: 'Successfully found all documents',
        });
      }
      return res.status(202).json({
        success: false,
        result: [],
        message: 'No document found by this request',
      });
    }

    const fields: { $or: Array<Record<string, unknown>> } = { $or: [] };
    for (const field of fieldsArray) {
      fields.$or.push({ [field]: { $regex: new RegExp(q, 'i') } });
    }

    const results = await Model.find({ ...fields, removed: false }).limit(20).exec();

    if (results.length >= 1) {
      return res.status(200).json({
        success: true,
        result: results,
        message: 'Successfully found all documents',
      });
    }
    return res.status(202).json({
      success: false,
      result: [],
      message: 'No document found by this request',
    });
  };

  methods.summary = async (req: Request, res: Response) => {
    const [total, stockIn, stockOut, adjustments] = await Promise.all([
      Model.countDocuments({ removed: false }),
      Model.countDocuments({ removed: false, type: 'in' }),
      Model.countDocuments({ removed: false, type: 'out' }),
      Model.countDocuments({ removed: false, type: 'adjustment' }),
    ]);

    return res.status(200).json({
      success: true,
      result: { total, stockIn, stockOut, adjustments },
      message: 'Successfully get inventory stock summary',
    });
  };

  return methods;
}

module.exports = modelController();

export {};
