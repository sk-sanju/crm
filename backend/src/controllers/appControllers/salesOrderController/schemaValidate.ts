const Joi = require('joi');

const itemSchema = Joi.object({
  _id: Joi.string().allow('').optional(),
  product: Joi.alternatives()
    .try(
      Joi.string().allow(''),
      Joi.object({
        _id: Joi.string().required(),
        name: Joi.string().allow(''),
      }).unknown(true)
    )
    .optional()
    .allow(null),
  productSnapshot: Joi.object().unknown(true).optional().allow(null),
  itemName: Joi.string().required(),
  description: Joi.string().allow('').optional(),
  quantity: Joi.number().min(1).default(1),
  price: Joi.number().min(0).default(0),
  total: Joi.number().optional(),
});

const schema = Joi.object({
  number: Joi.number(),
  year: Joi.number(),
  date: Joi.date().required(),
  expiredDate: Joi.date().required(),
  client: Joi.alternatives().try(Joi.string(), Joi.object({ _id: Joi.string().required() }).unknown(true)).optional(),
  items: Joi.array().items(itemSchema).min(1).required(),
  taxRate: Joi.number().default(0).allow(null),
  subTotal: Joi.number().optional(),
  taxTotal: Joi.number().optional(),
  total: Joi.number().optional(),
  discount: Joi.number().default(0).allow(null),
  currency: Joi.string().default('NA'),
  status: Joi.string().valid('draft', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'invoiced').default('draft'),
  notes: Joi.string().allow('').optional(),
});

module.exports = schema;

export {};