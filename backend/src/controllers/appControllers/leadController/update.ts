const crudUpdate = require('@/controllers/middlewaresControllers/createCRUDController/update');
import { resolveLeadBuyerType, syncLeadCustomer } from './convertLeadToClient';

import type { Request, Response } from 'express';

module.exports = async (Model: any, req: Request, res: Response) => {
  if (
    req.body &&
    typeof req.body === 'object' &&
    !Array.isArray(req.body) &&
    typeof req.body.isBulkBuyer === 'boolean' &&
    req.body.buyerType === undefined
  ) {
    req.body.buyerType = resolveLeadBuyerType(req.body);
  }

  const outcome = await crudUpdate.performUpdate(Model, req);
  if (outcome.status !== 200) {
    return res.status(outcome.status).json(outcome.body);
  }

  const synced = await syncLeadCustomer(Model, outcome.body.result);

  return res.status(200).json({
    success: true,
    result: synced.lead,
    customer: synced.client,
    message: synced.client
      ? `Lead updated and synced with ${synced.client.customerType === 'wholesale' ? 'Wholesale' : 'Retail'} Customer`
      : outcome.body.message,
  });
};

export {};
