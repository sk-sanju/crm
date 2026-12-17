const mongoose = require('@/db/pgOrm');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { withTransaction } = require('@/config/database');

const ProductModel = mongoose.model('Product');
const InvoiceModel = mongoose.model('Invoice');

const { calculate } = require('@/helpers');
const { increaseBySettingKey } = require('@/middlewares/settings');
const stockService = require('@/services/stockService');
const schema = require('./schemaValidate');

import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import type { AuthenticatedRequest } from '@/types/common';

const resolveProductRef = (item: { product?: { _id: string } | string }) => {
  const ref = item.product;
  return typeof ref === 'object' && ref ? ref._id : ref;
};

const resolveClientRef = (client: { _id?: string } | string | undefined) => {
  return typeof client === 'object' && client ? client._id : client;
};

// Helper: resolve products in items, auto-fill name/price, and snapshot.
// Quotes are proposals and do NOT affect product stock. Stock is only moved
// when a quote is converted into a confirmed invoice.
const processItems = async (
  items: Array<{
    product?: { _id: string } | string;
    quantity?: number;
    itemName?: string;
    price?: number;
    description?: string;
  }>
) => {
  let subTotal = 0;
  const processedItems = [];

  for (const item of items) {
    const quantity = item.quantity || 1;
    let itemName = item.itemName || '';
    let price = item.price || 0;
    let productSnapshot = null;
    let productId = null;

    const productRef = resolveProductRef(item);
    if (productRef) {
      const product = await ProductModel.findOne({ _id: productRef, removed: false }).exec();
      if (product) {
        productId = product._id;
        itemName = itemName || product.name;
        price = item.price !== undefined && item.price !== null ? item.price : product.price;
        productSnapshot = { name: product.name, price: product.price };
      }
    }

    const itemTotal = calculate.multiply(quantity, price);

    processedItems.push({
      product: productId,
      productSnapshot,
      itemName,
      description: item.description || '',
      quantity,
      price,
      total: itemTotal,
    });

    subTotal = calculate.add(subTotal, itemTotal);
  }

  return { processedItems, subTotal };
};

function modelController() {
  const Model = mongoose.model('Quote');
  const methods = createCRUDController('Quote');

  methods.create = async (req: Request, res: Response) => {
    let body = req.body;

    const { error, value } = schema.validate(body);
    if (error) {
      const { details } = error;
      return res.status(400).json({
        success: false,
        result: null,
        message: details[0]?.message,
      });
    }

    const { items = [], taxRate = 0, discount = 0 } = value;

    if (items.length === 0) {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Items cannot be empty',
      });
    }

    let { processedItems, subTotal } = await processItems(items);

    const taxTotal = calculate.multiply(subTotal, taxRate / 100);
    const total = calculate.add(subTotal, taxTotal);

    body['subTotal'] = subTotal;
    body['taxTotal'] = taxTotal;
    body['total'] = total;
    body['items'] = processedItems;

    let paymentStatus = calculate.sub(total, discount) === 0 ? 'paid' : 'unpaid';
    body['paymentStatus'] = paymentStatus;
    body['createdBy'] = (req as AuthenticatedRequest).admin?._id;

    const result = await new Model(body).save();
    const fileId = 'quote-' + result._id + '.pdf';
    await Model.findOneAndUpdate(
      { _id: result._id },
      { pdf: fileId },
      { new: true }
    ).exec();

    // Quotes are proposals: they do not deduct product stock.
    // Stock is moved when the quote is converted to a confirmed invoice.

    increaseBySettingKey({ settingKey: 'last_quote_number' });

    return res.status(200).json({
      success: true,
      result,
      message: 'Quote created successfully',
    });
  };

  methods.update = async (req: Request, res: Response) => {
    let body = req.body;

    const { error, value } = schema.validate(body);
    if (error) {
      const { details } = error;
      return res.status(400).json({
        success: false,
        result: null,
        message: details[0]?.message,
      });
    }

    const previousQuote = await Model.findOne({ _id: req.params.id, removed: false });
    if (!previousQuote) {
      return res.status(404).json({
        success: false,
        result: null,
        message: 'No document found ',
      });
    }

    const { items = [], taxRate = 0, discount = 0 } = req.body;
    if (items.length === 0) {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Items cannot be empty',
      });
    }

    let { processedItems, subTotal } = await processItems(items);

    const taxTotal = calculate.multiply(subTotal, taxRate / 100);
    const total = calculate.add(subTotal, taxTotal);

    body['subTotal'] = subTotal;
    body['taxTotal'] = taxTotal;
    body['total'] = total;
    body['items'] = processedItems;
    body['pdf'] = 'quote-' + req.params.id + '.pdf';
    if (body.hasOwnProperty('currency')) {
      delete body.currency;
    }

    let paymentStatus =
      calculate.sub(total, discount) === 0 ? 'paid' : 'unpaid';
    body['paymentStatus'] = paymentStatus;

    const result = await Model.findOneAndUpdate(
      { _id: req.params.id, removed: false },
      body,
      { new: true }
    ).exec();

    // Quotes are proposals: they do not deduct or restore product stock.
    // Stock is moved when the quote is converted to a confirmed invoice.

    return res.status(200).json({
      success: true,
      result,
      message: 'Quote updated successfully',
    });
  };

  methods.delete = async (req: Request, res: Response) => {
    const deletedQuote = await Model.findOneAndUpdate(
      { _id: req.params.id, removed: false },
      { $set: { removed: true } }
    ).exec();

    if (!deletedQuote) {
      return res.status(404).json({
        success: false,
        result: null,
        message: 'Quote not found',
      });
    }

    // Restore stock
    // Quotes are proposals: they never affected product stock, so nothing to restore.

    return res.status(200).json({
      success: true,
      result: deletedQuote,
      message: 'Quote deleted successfully',
    });
  };

  methods.mail = async (req: Request, res: Response) => {
    return res.status(200).json({
      success: false,
      result: null,
      message: 'Email feature is not configured',
    });
  };

  methods.convert = async (req: Request, res: Response) => {
    const quote = await Model.findOne({ _id: req.params.id, removed: false }).exec();
    if (!quote) {
      return res.status(404).json({
        success: false,
        result: null,
        message: 'Quote not found',
      });
    }

    if (quote.status === 'declined') {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Cannot convert declined Quote',
      });
    }

    if (quote.status === 'expired') {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Cannot convert expired Quote',
      });
    }

    if (quote.convertedInvoice) {
      const existingByRef = await InvoiceModel.findOne({
        _id: quote.convertedInvoice,
        removed: false,
      }).exec();
      if (existingByRef) {
        return res.status(400).json({
          success: false,
          result: existingByRef,
          message: 'Quote already converted to Invoice',
        });
      }
    }

    const existingConverted = await InvoiceModel.findOne({
      'converted.quote': quote._id,
      removed: false,
    }).exec();
    if (existingConverted) {
      return res.status(400).json({
        success: false,
        result: existingConverted,
        message: 'Quote already converted to Invoice',
      });
    }

    const quoteItems = Array.isArray(quote.items) ? quote.items : [];
    if (quoteItems.length === 0) {
      return res.status(400).json({
        success: false,
        result: null,
        message: 'Quote has no items to convert',
      });
    }

    const requiredByProduct = new Map<string, number>();
    let subTotal = 0;
    const invoiceItems = quoteItems.map((item: any) => {
      const productId = resolveProductRef(item);
      const quantity = Number(item.quantity) || 1;
      const price = Number(item.price) || 0;
      const total = calculate.multiply(quantity, price);
      subTotal = calculate.add(subTotal, total);

      if (productId) {
        const key = String(productId);
        requiredByProduct.set(key, (requiredByProduct.get(key) || 0) + quantity);
      }

      const mapped: any = {
        product: productId || null,
        itemName: item.itemName,
        description: item.description || '',
        quantity,
        price,
        total,
      };
      if (item.productSnapshot && item.productSnapshot.name) {
        mapped.productSnapshot = item.productSnapshot;
      }
      return mapped;
    });

    for (const [productId, requiredQty] of requiredByProduct.entries()) {
      const product = await ProductModel.findOne({ _id: productId, removed: false }).exec();
      if (!product) {
        return res.status(400).json({
          success: false,
          result: null,
          message: `Product not found: ${productId}`,
        });
      }
      if (product.trackStock) {
        const available = (product.stockQuantity || 0) - (product.reservedQuantity || 0);
        if (available < requiredQty && !product.allowBackorder) {
          return res.status(400).json({
            success: false,
            result: null,
            message: `Insufficient stock for "${product.name}". Available: ${available}, Requested: ${requiredQty}`,
          });
        }
      }
    }

    const taxRate = Number(quote.taxRate) || 0;
    const discount = Number(quote.discount) || 0;
    const taxTotal = calculate.multiply(subTotal, taxRate / 100);
    const total = calculate.add(subTotal, taxTotal);
    const paymentStatus = calculate.sub(total, discount) <= 0 ? 'paid' : 'unpaid';
    const clientId = resolveClientRef(quote.client);
    const adminId = (req as AuthenticatedRequest).admin?._id || quote.createdBy;

    const nextInvoiceNumber = await increaseBySettingKey({
      settingKey: 'last_invoice_number',
    });
    const currentYear = new Date().getFullYear();
    const now = new Date();
    const quoteExpired = quote.expiredDate ? new Date(quote.expiredDate) : null;
    const expiredDate =
      quoteExpired && quoteExpired > now
        ? quoteExpired
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    try {
      const createdInvoice = await withTransaction(async (session: PoolClient) => {
        const savedInvoice = await new InvoiceModel({
          createdBy: adminId,
          date: now,
          expiredDate,
          client: clientId,
          converted: {
            from: 'quote',
            quote: quote._id,
          },
          items: invoiceItems,
          taxRate,
          subTotal,
          taxTotal,
          total,
          currency: quote.currency || 'NA',
          discount,
          paymentStatus,
          status: 'pending',
          notes: quote.notes || '',
          number: Number(nextInvoiceNumber) || 1,
          year: currentYear,
        }).save({ session });

        const fileId = 'invoice-' + savedInvoice._id + '.pdf';
        const updatedInvoice = await InvoiceModel.findOneAndUpdate(
          { _id: savedInvoice._id },
          { pdf: fileId },
          { new: true, session }
        ).exec();

        for (const item of invoiceItems) {
          if (item.product && item.quantity) {
            await stockService.deductStock({
              productId: item.product,
              quantity: item.quantity,
              reference: savedInvoice._id.toString(),
              referenceModel: 'Invoice',
              notes: `Stock for invoice ${savedInvoice.number || savedInvoice._id} (from quote ${quote.number || quote._id})`,
              createdBy: adminId,
              session,
            });
          }
        }

        await Model.findOneAndUpdate(
          { _id: quote._id, removed: false },
          { status: 'accepted', convertedInvoice: savedInvoice._id, updated: new Date() },
          { session }
        ).exec();

        return updatedInvoice || savedInvoice;
      });

      return res.status(200).json({
        success: true,
        result: createdInvoice,
        message: 'Quote converted to Invoice successfully',
      });
    } catch (error: unknown) {
      const err = error as { code?: string; message?: string };
      if (err?.code === 'INSUFFICIENT_STOCK' || err?.code === 'PRODUCT_NOT_FOUND') {
        return res.status(400).json({
          success: false,
          result: null,
          message: err.message,
        });
      }
      throw error;
    }
  };

  return methods;
}

module.exports = modelController();

export {};
