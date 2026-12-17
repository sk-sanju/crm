const mongoose = require('@/db/pgOrm');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const crudUpdate = require('@/controllers/middlewaresControllers/createCRUDController/update');
const stockService = require('@/services/stockService');

const summary = require('./summary');

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

function modelController() {
  const Model = mongoose.model('Product');
  const methods = createCRUDController('Product');

  methods.create = async (req: Request, res: Response) => {
    const {
      name,
      sku,
      image,
      description,
      category,
      price,
      costPrice,
      stockQuantity,
      minStock,
      unit,
      taxRate,
      trackStock,
      allowBackorder,
      station,
      prepTime,
      modifierGroups,
      enabled,
    } = req.body;

    const result = await new Model({
      name,
      sku,
      image,
      description,
      category,
      price,
      costPrice,
      stockQuantity,
      minStock,
      unit,
      taxRate,
      trackStock,
      allowBackorder,
      station,
      prepTime,
      modifierGroups,
      enabled: enabled !== undefined ? enabled : true,
      createdBy: (req as AuthenticatedRequest).admin?._id,
      created: new Date(),
      updated: new Date(),
    }).save();

    return res.status(200).json({
      success: true,
      result,
      message: 'Product created successfully',
    });
  };

  methods.update = async (req: Request, res: Response) => {
    const existing = await Model.findOne({ _id: req.params.id, removed: false }).exec();
    const previousStock = Number(existing?.stockQuantity) || 0;

    const outcome = await crudUpdate.performUpdate(Model, req);
    if (outcome.status !== 200) {
      return res.status(outcome.status).json(outcome.body);
    }

    if (
      existing &&
      req.body &&
      typeof req.body === 'object' &&
      Object.prototype.hasOwnProperty.call(req.body, 'stockQuantity')
    ) {
      await stockService.recordProductStockUpdate({
        product: outcome.body.result,
        previousStock,
        nextStock: outcome.body.result?.stockQuantity,
        createdBy: (req as AuthenticatedRequest).admin?._id,
      });
    }

    return res.status(outcome.status).json(outcome.body);
  };

  methods.summary = (req: Request, res: Response) => summary(Model, req, res);
  return methods;
}

module.exports = modelController();

export {};
