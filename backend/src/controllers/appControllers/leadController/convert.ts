import { resolveLeadBuyerType, syncLeadCustomer, type CustomerSegment } from './convertLeadToClient';

import type { Request, Response } from 'express';

module.exports = async (Model: any, req: Request, res: Response) => {
  const lead = await Model.findOne({ _id: req.params.id, removed: false }).exec();
  if (!lead) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'Lead not found',
    });
  }

  const requestedSource = {
    buyerType: req.body?.buyerType ?? req.query?.buyerType,
    isBulkBuyer: req.body?.isBulkBuyer ?? (req.query?.isBulkBuyer === 'true' ? true : req.query?.isBulkBuyer === 'false' ? false : undefined),
  };

  let explicitType: CustomerSegment | undefined;
  if (requestedSource.buyerType !== undefined || requestedSource.isBulkBuyer !== undefined) {
    explicitType = resolveLeadBuyerType(requestedSource);
  }

  const synced = await syncLeadCustomer(Model, lead, {
    forceConvert: true,
    customerType: explicitType,
  });

  const label = synced.client?.customerType === 'wholesale' ? 'Wholesale Customer' : 'Retail Customer';
  return res.status(200).json({
    success: true,
    result: synced,
    message: `Lead converted to ${label}`,
  });
};

export {};
