const mongoose = require('@/db/pgOrm');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const paginatedList = require('@/controllers/middlewaresControllers/createCRUDController/paginatedList');
const search = require('@/controllers/middlewaresControllers/createCRUDController/search');

import type { Request, Response } from 'express';

const summary = require('./summary');

/**
 * Legacy client records created before `customerType` existed do not have a stored
 * `customerType` value, so retail queries match every record not marked wholesale.
 */
function resolveCustomerTypeFilter(req: Request): Record<string, unknown> {
  if (req.query.filter === 'customerType' && req.query.equal === 'retail') {
    return { customerType: { $ne: 'wholesale' } };
  }
  return {};
}

function modelController() {
  const Model = mongoose.model('Client');
  const methods = createCRUDController('Client');
  const baseFilter = methods.filter;

  methods.list = (req: Request, res: Response) => {
    return paginatedList(Model, req, res, resolveCustomerTypeFilter(req));
  };

  methods.search = (req: Request, res: Response) => {
    return search(Model, req, res, resolveCustomerTypeFilter(req));
  };

  methods.filter = async (req: Request, res: Response) => {
    if (req.query.filter === 'customerType' && req.query.equal === 'retail') {
      const result = await Model.find({
        removed: false,
        customerType: { $ne: 'wholesale' },
      }).exec();
      return res.status(200).json({
        success: true,
        result,
        message: 'Successfully found all documents  ',
      });
    }
    return baseFilter(req, res);
  };

  methods.summary = (req: Request, res: Response) => summary(Model, req, res);
  return methods;
}

module.exports = modelController();

export {};
