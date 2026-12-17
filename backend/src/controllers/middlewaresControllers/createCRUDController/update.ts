import type { Request, Response } from 'express';

const protectedFields = new Set(['_id', '__v', 'removed', 'created', 'updated', 'createdBy']);

const containsMongoOperator = (value: unknown): boolean => {
  if (Array.isArray(value)) {
    return value.some(containsMongoOperator);
  }

  if (value && typeof value === 'object') {
    return Object.entries(value).some(
      ([key, nestedValue]) =>
        key.startsWith('$') || key.includes('.') || containsMongoOperator(nestedValue)
    );
  }

  return false;
};

const performUpdate = async (Model: any, req: Request) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || containsMongoOperator(body)) {
    return {
      status: 400,
      body: {
        success: false,
        result: null,
        message: 'Invalid update document',
      },
    };
  }

  const allowedFields = new Set(
    Object.keys(Model.schema.paths)
      .map((path) => path.split('.')[0])
      .filter((field) => !protectedFields.has(field))
  );
  const updates: Record<string, unknown> = Object.fromEntries(
    Object.entries(body).filter(([field]) => allowedFields.has(field))
  );
  // Always refresh the updated timestamp on write.
  updates.updated = new Date();

  const result = await Model.findOneAndUpdate(
    {
      _id: req.params.id,
      removed: false,
    },
    { $set: updates },
    {
      new: true, // return the new result instead of the old one
      runValidators: true,
    }
  ).exec();
  if (!result) {
    return {
      status: 404,
      body: {
        success: false,
        result: null,
        message: 'No document found ',
      },
    };
  }
  return {
    status: 200,
    body: {
      success: true,
      result,
      message: 'we update this document ',
    },
  };
};

const update = async (Model: any, req: Request, res: Response) => {
  const outcome = await performUpdate(Model, req);
  return res.status(outcome.status).json(outcome.body);
};

update.performUpdate = performUpdate;

module.exports = update;

export {};
