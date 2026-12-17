import { Schema, model } from '@/db/pgOrm';

const paymentSchema = new Schema({
  removed: {
    type: Boolean,
    default: false,
  },

  createdBy: { type: Schema.ObjectId, ref: 'Admin', autopopulate: true, required: true },
  number: {
    type: Number,
    required: true,
  },
  isGuest: { type: Boolean, default: false },
  client: {
    type: Schema.ObjectId,
    ref: 'Client',
    autopopulate: true,
    required: function (this: any) {
      return !this.isGuest;
    },
  },
  invoice: {
    type: Schema.ObjectId,
    ref: 'Invoice',
    required: true,
    autopopulate: true,
  },
  date: {
    type: Date,
    default: Date.now,
    required: true,
  },
  paymentMode: {
    type: Schema.ObjectId,
    ref: 'PaymentMode',
    autopopulate: true,
  },
  amount: {
    type: Number,
    required: true,
  },
  currency: {
    type: String,
    default: 'NA',
    uppercase: true,
    required: true,
  },
  ref: {
    type: String,
  },
  description: {
    type: String,
  },
  updated: {
    type: Date,
    default: Date.now,
  },
  created: {
    type: Date,
    default: Date.now,
  },
});
export interface IPayment {
  _id?: string;
  removed?: boolean;
  createdBy: string | { _id: string };
  number: number;
  client: string | { _id: string; name?: string };
  invoice: string | { _id: string; number?: number };
  paymentMode?: string | { _id: string; name?: string };
  date: Date;
  amount: number;
  currency?: string;
  ref?: string;
  description?: string;
  created?: Date;
  updated?: Date;
}

const Payment = model<IPayment>('Payment', paymentSchema);
module.exports = Payment;

export {};
