interface StockError extends Error {
  code?: string;
  available?: number;
}

interface StockOptions {
  productId: string;
  quantity: number;
  type?: 'in' | 'out' | 'adjustment';
  reference?: string;
  referenceModel?: string;
  notes?: string;
  createdBy?: string;
  session?: any;
  unitCost?: number;
}

const { getPool } = require('@/config/database');
const { model } = require('@/db/pgOrm');

const ProductModel = model('Product');
const InventoryStockModel = model('InventoryStock');

/**
 * Centralized stock service backed by atomic PostgreSQL updates.
 *
 * Every mutation that affects product stock or creates an InventoryStock movement
 * goes through here so that:
 *   * Product.stockQuantity and Product.reservedQuantity stay in sync with
 *     InventoryStock movements (single source of truth).
 *   * Check-and-decrement is atomic in a single SQL UPDATE statement.
 */
const stockService = {
  async deductStock({
    productId,
    quantity,
    reference,
    referenceModel,
    notes,
    createdBy,
    session = null,
  }: StockOptions) {
    if (!quantity || quantity <= 0) {
      const err: StockError = new Error('Quantity must be greater than zero');
      err.code = 'INVALID_QUANTITY';
      throw err;
    }

    const executor = session || getPool();
    const atomicRes = await executor.query(
      `UPDATE products
       SET data = jsonb_set(
         data,
         '{stockQuantity}',
         to_jsonb(COALESCE((data->>'stockQuantity')::numeric, 0) - $2::numeric)
       ),
       updated = NOW()
       WHERE _id = $1
         AND removed = FALSE
         AND COALESCE((data->>'trackStock')::boolean, true) = true
         AND (COALESCE((data->>'stockQuantity')::numeric, 0) - COALESCE((data->>'reservedQuantity')::numeric, 0)) >= $2::numeric
       RETURNING _id, removed, created, updated, data`,
      [String(productId), Number(quantity)]
    );

    if (atomicRes.rows.length > 0) {
      const updated = ProductModel._fromRow(atomicRes.rows[0], false);
      await new InventoryStockModel({
        product: productId,
        type: 'out',
        quantity,
        reference,
        referenceModel,
        notes: notes || 'Stock out',
        createdBy,
        created: new Date(),
        updated: new Date(),
      }).save({ session });
      return { product: updated, reserved: false };
    }

    const product = await ProductModel.findOne({ _id: productId, removed: false })
      .session(session)
      .exec();
    if (!product) {
      const err: StockError = new Error('Product not found');
      err.code = 'PRODUCT_NOT_FOUND';
      throw err;
    }
    if (!product.trackStock) {
      return { product, reserved: false };
    }

    const available =
      (product.stockQuantity || 0) - (product.reservedQuantity || 0);
    if (!product.allowBackorder) {
      const err: StockError = new Error(
        `Insufficient stock for "${product.name}". Available: ${available}, Requested: ${quantity}`
      );
      err.code = 'INSUFFICIENT_STOCK';
      err.available = available;
      throw err;
    }

    const backorderRes = await executor.query(
      `UPDATE products
       SET data = jsonb_set(
         data,
         '{stockQuantity}',
         to_jsonb(COALESCE((data->>'stockQuantity')::numeric, 0) - $2::numeric)
       ),
       updated = NOW()
       WHERE _id = $1 AND removed = FALSE
       RETURNING _id, removed, created, updated, data`,
      [String(productId), Number(quantity)]
    );
    const updatedBackorder = backorderRes.rows[0]
      ? ProductModel._fromRow(backorderRes.rows[0], false)
      : product;

    await new InventoryStockModel({
      product: productId,
      type: 'out',
      quantity,
      reference,
      referenceModel,
      notes: notes || 'Stock out (backorder)',
      createdBy,
      created: new Date(),
      updated: new Date(),
    }).save({ session });
    return { product: updatedBackorder, reserved: false };
  },

  async restoreStock({
    productId,
    quantity,
    reference,
    referenceModel,
    notes,
    createdBy,
    session = null,
  }: StockOptions) {
    if (!quantity || quantity <= 0) {
      const err: StockError = new Error('Quantity must be greater than zero');
      err.code = 'INVALID_QUANTITY';
      throw err;
    }

    const product = await ProductModel.findOne({ _id: productId, removed: false })
      .session(session)
      .exec();
    if (!product) {
      const err: StockError = new Error('Product not found');
      err.code = 'PRODUCT_NOT_FOUND';
      throw err;
    }
    if (!product.trackStock) {
      return { product, reserved: false };
    }

    const executor = session || getPool();
    await executor.query(
      `UPDATE products
       SET data = jsonb_set(
         data,
         '{stockQuantity}',
         to_jsonb(COALESCE((data->>'stockQuantity')::numeric, 0) + $2::numeric)
       ),
       updated = NOW()
       WHERE _id = $1 AND removed = FALSE`,
      [String(productId), Number(quantity)]
    );

    await new InventoryStockModel({
      product: productId,
      type: 'in',
      quantity,
      reference,
      referenceModel,
      notes: notes || 'Stock in',
      createdBy,
      created: new Date(),
      updated: new Date(),
    }).save({ session });

    return { product, reserved: false };
  },

  async reserveStock({
    productId,
    quantity,
    reference,
    referenceModel,
    notes,
    createdBy,
    session = null,
  }: StockOptions) {
    if (!quantity || quantity <= 0) {
      const err: StockError = new Error('Quantity must be greater than zero');
      err.code = 'INVALID_QUANTITY';
      throw err;
    }

    const product = await ProductModel.findOne({ _id: productId, removed: false })
      .session(session)
      .exec();
    if (!product) {
      const err: StockError = new Error('Product not found');
      err.code = 'PRODUCT_NOT_FOUND';
      throw err;
    }
    if (!product.trackStock) {
      return { product, reserved: false };
    }

    const available =
      (product.stockQuantity || 0) - (product.reservedQuantity || 0);
    if (available < quantity && !product.allowBackorder) {
      const err: StockError = new Error(
        `Insufficient available stock for "${product.name}". Available: ${available}, Requested: ${quantity}`
      );
      err.code = 'INSUFFICIENT_STOCK';
      err.available = available;
      throw err;
    }

    const executor = session || getPool();
    await executor.query(
      `UPDATE products
       SET data = jsonb_set(
         data,
         '{reservedQuantity}',
         to_jsonb(COALESCE((data->>'reservedQuantity')::numeric, 0) + $2::numeric)
       ),
       updated = NOW()
       WHERE _id = $1 AND removed = FALSE`,
      [String(productId), Number(quantity)]
    );

    return { product, reserved: true };
  },

  async releaseStock({
    productId,
    quantity,
    reference,
    referenceModel,
    notes,
    createdBy,
    session = null,
  }: StockOptions) {
    if (!quantity || quantity <= 0) {
      const err: StockError = new Error('Quantity must be greater than zero');
      err.code = 'INVALID_QUANTITY';
      throw err;
    }

    const product = await ProductModel.findOne({ _id: productId, removed: false })
      .session(session)
      .exec();
    if (!product) {
      const err: StockError = new Error('Product not found');
      err.code = 'PRODUCT_NOT_FOUND';
      throw err;
    }
    if (!product.trackStock) {
      return { product, reserved: false };
    }

    const executor = session || getPool();
    await executor.query(
      `UPDATE products
       SET data = jsonb_set(
         data,
         '{reservedQuantity}',
         to_jsonb(GREATEST(0, COALESCE((data->>'reservedQuantity')::numeric, 0) - $2::numeric))
       ),
       updated = NOW()
       WHERE _id = $1 AND removed = FALSE`,
      [String(productId), Number(quantity)]
    );

    return { product, reserved: true };
  },

  async adjustStock({
    productId,
    type,
    quantity,
    reference,
    referenceModel,
    notes,
    createdBy,
    session = null,
    unitCost,
  }: StockOptions) {
    if (!quantity || quantity <= 0) {
      const err: StockError = new Error('Quantity must be greater than zero');
      err.code = 'INVALID_QUANTITY';
      throw err;
    }
    if (!type || !['in', 'out', 'adjustment'].includes(type)) {
      const err: StockError = new Error('Invalid stock movement type');
      err.code = 'INVALID_TYPE';
      throw err;
    }

    const product = await ProductModel.findOne({ _id: productId, removed: false })
      .session(session)
      .exec();
    if (!product) {
      const err: StockError = new Error('Product not found');
      err.code = 'PRODUCT_NOT_FOUND';
      throw err;
    }
    if (!product.trackStock) {
      return { product };
    }

    let inc = 0;
    if (type === 'in' || type === 'adjustment') {
      inc = quantity;
    } else if (type === 'out') {
      const available =
        (product.stockQuantity || 0) - (product.reservedQuantity || 0);
      if (available < quantity && !product.allowBackorder) {
        const err: StockError = new Error(
          `Insufficient available stock for "${product.name}". Available: ${available}, Requested: ${quantity}`
        );
        err.code = 'INSUFFICIENT_STOCK';
        err.available = available;
        throw err;
      }
      inc = -quantity;
    }

    const executor = session || getPool();
    await executor.query(
      `UPDATE products
       SET data = jsonb_set(
         data,
         '{stockQuantity}',
         to_jsonb(COALESCE((data->>'stockQuantity')::numeric, 0) + $2::numeric)
       ),
       updated = NOW()
       WHERE _id = $1 AND removed = FALSE`,
      [String(productId), Number(inc)]
    );

    const costTotal = unitCost != null ? calculateRound(unitCost * quantity) : null;
    await new InventoryStockModel({
      product: productId,
      type,
      quantity,
      reference,
      referenceModel,
      notes: notes || `Manual stock ${type}`,
      unitCost,
      costTotal,
      createdBy,
      created: new Date(),
      updated: new Date(),
    }).save({ session });

    return { product, type, quantity };
  },

  async confirmReservation({
    productId,
    quantity,
    reference,
    referenceModel,
    notes,
    createdBy,
    session = null,
  }: StockOptions) {
    if (!quantity || quantity <= 0) {
      const err: StockError = new Error('Quantity must be greater than zero');
      err.code = 'INVALID_QUANTITY';
      throw err;
    }

    const product = await ProductModel.findOne({ _id: productId, removed: false })
      .session(session)
      .exec();
    if (!product) {
      const err: StockError = new Error('Product not found');
      err.code = 'PRODUCT_NOT_FOUND';
      throw err;
    }
    if (!product.trackStock) {
      return { product, reserved: false };
    }

    if ((product.reservedQuantity || 0) < quantity) {
      const err: StockError = new Error(
        `Not enough reserved stock for "${product.name}". Reserved: ${product.reservedQuantity}, Requested: ${quantity}`
      );
      err.code = 'INSUFFICIENT_RESERVATION';
      throw err;
    }

    const executor = session || getPool();
    await executor.query(
      `UPDATE products
       SET data = jsonb_set(
         jsonb_set(
           data,
           '{reservedQuantity}',
           to_jsonb(COALESCE((data->>'reservedQuantity')::numeric, 0) - $2::numeric)
         ),
         '{stockQuantity}',
         to_jsonb(COALESCE((data->>'stockQuantity')::numeric, 0) - $2::numeric)
       ),
       updated = NOW()
       WHERE _id = $1 AND removed = FALSE`,
      [String(productId), Number(quantity)]
    );

    await new InventoryStockModel({
      product: productId,
      type: 'out',
      quantity,
      reference,
      referenceModel,
      notes: notes || 'Stock out (reservation confirmed)',
      createdBy,
      created: new Date(),
      updated: new Date(),
    }).save({ session });

    return { product, reserved: false };
  },

  async getAvailableStock(productId: string, session: any = null) {
    const product = await ProductModel.findOne({ _id: productId, removed: false })
      .session(session)
      .lean()
      .exec();
    if (!product) return null;
    return (product.stockQuantity || 0) - (product.reservedQuantity || 0);
  },

  async recordProductStockUpdate({
    product,
    previousStock,
    nextStock,
    createdBy,
    session = null,
  }: {
    product: any;
    previousStock: number;
    nextStock: number;
    createdBy?: string;
    session?: any;
  }) {
    if (!product || product.trackStock === false) return null;
    const prev = Number(previousStock) || 0;
    const next = Number(nextStock) || 0;
    const delta = calculateRound(next - prev);
    if (delta === 0) return null;

    const quantity = Math.abs(delta);
    const type: 'in' | 'out' = delta > 0 ? 'in' : 'out';
    const unitCost = product.costPrice != null ? Number(product.costPrice) : undefined;
    const costTotal = unitCost != null ? calculateRound(unitCost * quantity) : undefined;
    const now = new Date();

    return await new InventoryStockModel({
      product: product._id,
      type,
      quantity,
      unitCost,
      costTotal,
      reference: product.sku || String(product._id),
      referenceModel: 'Product',
      notes: `Product stock updated (${prev} -> ${next})`,
      enabled: true,
      createdBy,
      created: now,
      updated: now,
    }).save({ session });
  },
};

function calculateRound(value: number) {
  const factor = 100;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

module.exports = stockService;

export {};
