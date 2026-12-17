import { Schema, model } from '@/db/pgOrm';

const productCategorySchema = new Schema({
  removed: {
    type: Boolean,
    default: false,
  },
  enabled: {
    type: Boolean,
    default: true,
  },

  name: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
  },
  createdBy: { type: Schema.ObjectId, ref: 'Admin' },
  created: {
    type: Date,
    default: Date.now,
  },
  updated: {
    type: Date,
    default: Date.now,
  },
});

export interface IProductCategory {
  _id?: string;
  removed?: boolean;
  enabled?: boolean;
  name: string;
  description?: string;
  createdBy?: string | { _id: string };
  created?: Date;
  updated?: Date;
}

const ProductCategory = model<IProductCategory>('ProductCategory', productCategorySchema);
module.exports = ProductCategory;

export {};
