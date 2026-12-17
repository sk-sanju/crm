const schema = require('./schemaValidate');
import { resolveLeadBuyerType, syncLeadCustomer } from './convertLeadToClient';

import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

module.exports = async (Model: any, req: Request, res: Response) => {
  const { error, value } = schema.validate(req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: error.details[0]?.message,
    });
  }

  const buyerType = resolveLeadBuyerType(value);
  const { isBulkBuyer: _ignoredBulkFlag, ...cleanValue } = value;

  const createdLead = await new Model({
    ...cleanValue,
    buyerType,
    removed: false,
    createdBy: (req as AuthenticatedRequest).admin?._id,
  }).save();

  const synced = await syncLeadCustomer(Model, createdLead);

  return res.status(200).json({
    success: true,
    result: synced.lead,
    customer: synced.client,
    message: synced.client
      ? `Lead created and added to ${synced.client.customerType === 'wholesale' ? 'Wholesale' : 'Retail'} Customer`
      : 'Lead created successfully',
  });
};

export {};
