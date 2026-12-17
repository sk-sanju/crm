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
    enum: ['new', 'reached', 'interested', 'not interested'],
    default: 'new',
  },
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
  status?: 'new' | 'reached' | 'interested' | 'not interested';
  notes?: string;
  source?: string;
  createdBy?: string | { _id: string };
  created?: Date;
  updated?: Date;
}

const Lead = model<ILead>('Lead', schema);
module.exports = Lead;

export {};
