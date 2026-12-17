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

  firstName: {
    type: String,
    required: true,
  },
  lastName: {
    type: String,
    required: true,
  },
  email: String,
  phone: String,
  company: String,
  jobTitle: String,
  address: String,
  country: String,
  status: {
    type: String,
    enum: ['new', 'reached', 'interested', 'purchased', 'not interested'],
    default: 'new',
  },
  buyerType: {
    type: String,
    enum: ['retail', 'wholesale'],
    default: 'retail',
  },
  converted: {
    type: Boolean,
    default: false,
  },
  convertedClient: { type: Schema.ObjectId, ref: 'Client' },
  convertedAt: Date,
  notes: String,
  source: String,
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

export interface ILead {
  _id?: string;
  removed?: boolean;
  enabled?: boolean;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
  address?: string;
  country?: string;
  status?: 'new' | 'reached' | 'interested' | 'purchased' | 'not interested';
  buyerType?: 'retail' | 'wholesale';
  converted?: boolean;
  convertedClient?: string | { _id: string };
  convertedAt?: Date;
  notes?: string;
  source?: string;
  createdBy?: string | { _id: string };
  created?: Date;
  updated?: Date;
}

const Lead = model<ILead>('Lead', schema);
module.exports = Lead;

export {};
