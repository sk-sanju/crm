import type { Request, Response } from 'express';
import { parseFilterQuery } from './filterHelper';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const search = async (
  Model: any,
  req: Request,
  res: Response,
  extraFilter: Record<string, unknown> = {}
) => {
  const fieldsArray = req.query.fields ? String(req.query.fields).split(',') : ['name'];
  const q = escapeRegExp(String(req.query.q ?? '').trim());

  const fields: { $or: Array<Record<string, unknown>> } = { $or: [] };

  for (const field of fieldsArray) {
    const trimmedField = field.trim();
    if (trimmedField) {
      fields.$or.push({ [trimmedField]: { $regex: new RegExp(q, 'i') } });
    }
  }

  const parsedFilter = parseFilterQuery(req);
  if (parsedFilter.error) {
    return res.status(400).json({
      success: false,
      result: [],
      message: parsedFilter.error,
    });
  }

  const queryFilter = {
    ...parsedFilter.condition,
    ...extraFilter,
    ...(fields.$or.length > 0 ? fields : {}),
  };

  // Return newest matching records first so recently created entities are immediately selectable.
  const results = await Model.find(queryFilter)
    .where('removed', false)
    .sort({ created: -1 })
    .populate()
    .limit(20)
    .exec();

  if (results.length >= 1) {
    return res.status(200).json({
      success: true,
      result: results,
      message: 'Successfully found all documents',
    });
  } else {
    return res
      .status(202)
      .json({
        success: false,
        result: [],
        message: 'No document found by this request',
      })
      .end();
  }
};

module.exports = search;

export {};
