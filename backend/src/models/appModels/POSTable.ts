import { Schema, model } from '@/db/pgOrm';

/**
 * POS floor-plan table.
 *
 * Represents a physical table (or a pickup/delivery lane) that a POS order can
 * be attached to. Status is kept in sync by the POS order workflow.
 */
const posTableSchema = new Schema({
  removed: {
    type: Boolean,
    default: false,
  },
  enabled: {
    type: Boolean,
    default: true,
  },

  posId: {
    type: Schema.ObjectId,
    ref: 'POS',
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  number: {
    type: String,
    trim: true,
  },
  seats: {
    type: Number,
    default: 2,
  },
  section: {
    type: String,
    default: 'Main Floor',
  },
  status: {
    type: String,
    enum: ['available', 'occupied', 'reserved', 'cleaning'],
    default: 'available',
    index: true,
  },
  currentOrder: {
    type: Schema.ObjectId,
    ref: 'POSOrder',
  },
  shape: {
    type: String,
    enum: ['square', 'round', 'rectangle'],
    default: 'square',
  },
  x: {
    type: Number,
    default: 0,
  },
  y: {
    type: Number,
    default: 0,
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

export interface IPOSTable {
  _id?: string;
  removed?: boolean;
  enabled?: boolean;
  posId?: string | { _id: string; name?: string };
  name: string;
  number?: string;
  seats?: number;
  section?: string;
  status?: 'available' | 'occupied' | 'reserved' | 'cleaning';
  currentOrder?: string | { _id: string };
  shape?: 'square' | 'round' | 'rectangle';
  x?: number;
  y?: number;
  createdBy?: string | { _id: string };
  created?: Date;
  updated?: Date;
}

const POSTable = model<IPOSTable>('POSTable', posTableSchema);
module.exports = POSTable;

export {};
