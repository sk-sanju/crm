import { Schema, model } from '@/db/pgOrm';

const schema = new Schema({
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
  },
  phone: String,
  country: String,
  address: String,
  email: String,
  customerType: {
    type: String,
    enum: ['retail', 'wholesale'],
    default: 'retail',
  },
  createdBy: { type: Schema.ObjectId, ref: 'Admin' },
  assigned: { type: Schema.ObjectId, ref: 'Admin' },
  created: {
    type: Date,
    default: Date.now,
  },
  updated: {
    type: Date,
    default: Date.now,
  },
});

export interface IClient {
  _id?: string;
  removed?: boolean;
  enabled?: boolean;
  name: string;
  phone?: string;
  country?: string;
  address?: string;
  email?: string;
  customerType?: 'retail' | 'wholesale';
  createdBy?: string | { _id: string; name?: string; email?: string };
  assigned?: string | { _id: string; name?: string; email?: string };
  created?: Date;
  updated?: Date;
}

const Client = model<IClient>('Client', schema);
module.exports = Client;

export {};
