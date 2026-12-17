import { request } from '@/request';
import type {
  PosAnalytics,
  PosClientSummary,
  PosConfig,
  PosEntity,
  PosLoyalty,
  PosMenuResponse,
  PosOrder,
  PosShift,
  PosTable,
  SalePayload,
} from './types';

const OFFLINE_QUEUE_KEY = 'pos_offline_sales_v1';

export interface QueuedSale {
  id: string;
  posId: string;
  payload: SalePayload;
  createdAt: string;
  attempts?: number;
  failed?: boolean;
  lastError?: string;
}

let flushInFlight: Promise<{ synced: number; remaining: number; failed: number }> | null = null;

function readQueue(): QueuedSale[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedSale[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedSale[]) {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore quota / privacy-mode failures.
  }
}

export const posOffline = {
  list(): QueuedSale[] {
    return readQueue();
  },
  count(): number {
    return readQueue().length;
  },
  remove(id: string): QueuedSale[] {
    const next = readQueue().filter((entry) => entry.id !== id);
    writeQueue(next);
    return next;
  },
  enqueue(posId: string, payload: SalePayload) {
    const queue = readQueue();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    queue.push({
      id,
      posId,
      payload: {
        ...payload,
        clientOrderKey: payload.clientOrderKey || id,
      },
      createdAt: new Date().toISOString(),
      attempts: 0,
      failed: false,
    });
    writeQueue(queue);
  },
  async flush(forceRetryFailed = false): Promise<{ synced: number; remaining: number; failed: number }> {
    if (flushInFlight) return flushInFlight;

    flushInFlight = (async () => {
      const queue = readQueue();
      if (queue.length === 0) return { synced: 0, remaining: 0, failed: 0 };

      const remaining: QueuedSale[] = [];
      let synced = 0;
      let failed = 0;

      for (const entry of queue) {
        if (entry.failed && !forceRetryFailed) {
          remaining.push(entry);
          failed += 1;
          continue;
        }
        try {
          const response = await request.post({
            entity: `/pos/${entry.posId}/process-sale`,
            jsonData: {
              ...entry.payload,
              clientOrderKey: entry.payload.clientOrderKey || entry.id,
              __offlineSync: true,
            },
          });
          if (response && response.success) {
            synced += 1;
          } else {
            // Backend rejected the request explicitly (e.g., 4xx stock/validation error).
            failed += 1;
            remaining.push({
              ...entry,
              attempts: (entry.attempts || 0) + 1,
              failed: true,
              lastError: String(response?.message || 'Validation rejected by server'),
            });
          }
        } catch (error: any) {
          const status = error?.response?.status;
          const serverMsg = error?.response?.data?.message || error?.message || 'Network error';
          if (status && status >= 400 && status < 500) {
            failed += 1;
            remaining.push({
              ...entry,
              attempts: (entry.attempts || 0) + 1,
              failed: true,
              lastError: String(serverMsg),
            });
          } else {
            remaining.push({
              ...entry,
              attempts: (entry.attempts || 0) + 1,
              lastError: String(serverMsg),
            });
          }
        }
      }
      writeQueue(remaining);
      return { synced, remaining: remaining.length, failed };
    })();

    try {
      return await flushInFlight;
    } finally {
      flushInFlight = null;
    }
  },
};

function unwrap<T>(response: { success?: boolean; result?: unknown; message?: string }): T {
  if (!response || response.success === false) {
    throw new Error(response?.message || 'Request failed');
  }
  return response.result as T;
}

export const posApi = {
  getMenu: async (id: string): Promise<PosMenuResponse> => {
    const response = await request.get({ entity: `/pos/${id}/menu` });
    return unwrap<PosMenuResponse>(response);
  },

  updatePos: async (
    id: string,
    data: { name?: string; type?: PosEntity['type']; config?: PosConfig }
  ): Promise<PosEntity> => {
    const response = await request.update({
      entity: 'pos',
      id,
      jsonData: data as Record<string, unknown>,
    });
    return unwrap<PosEntity>(response);
  },

  createQuickClient: async (data: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    customerType: 'retail' | 'wholesale';
  }): Promise<PosClientSummary> => {
    const response = await request.create({
      entity: 'client',
      jsonData: data as Record<string, unknown>,
    });
    return unwrap<PosClientSummary>(response);
  },

  initializeSample: async (id: string, type: string) => {
    const response = await request.post({
      entity: `/pos/${id}/initialize-sample`,
      jsonData: { type },
    });
    return unwrap(response);
  },

  listTables: async (id: string): Promise<PosTable[]> => {
    const response = await request.get({ entity: `/pos/${id}/tables` });
    return unwrap<PosTable[]>(response);
  },

  createTable: async (id: string, data: Partial<PosTable>) => {
    const response = await request.post({ entity: `/pos/${id}/tables`, jsonData: data });
    return unwrap<PosTable>(response);
  },

  updateTable: async (id: string, tableId: string, data: Partial<PosTable>) => {
    const response = await request.patch({
      entity: `/pos/${id}/tables/${tableId}`,
      jsonData: data as Record<string, unknown>,
    });
    return unwrap<PosTable>(response);
  },

  deleteTable: async (id: string, tableId: string) => {
    const response = await request.del({ entity: `/pos/${id}/tables/${tableId}` });
    return response;
  },

  listOrdersQuery: async (
    id: string,
    params: Record<string, string | number | undefined> = {}
  ): Promise<PosOrder[]> => {
    const query = Object.entries(params)
      .filter(([, value]) => value !== undefined && value !== '')
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
      .join('&');
    const response = await request.get({ entity: `/pos/${id}/orders${query ? `?${query}` : ''}` });
    return unwrap<PosOrder[]>(response);
  },

  holdOrder: async (id: string, payload: SalePayload): Promise<PosOrder> => {
    const response = await request.post({ entity: `/pos/${id}/orders`, jsonData: payload as unknown as Record<string, unknown> });
    return unwrap<PosOrder>(response);
  },

  createKitchenOrder: async (id: string, payload: SalePayload): Promise<PosOrder> => {
    const response = await request.post({
      entity: `/pos/${id}/orders/kitchen`,
      jsonData: payload as unknown as Record<string, unknown>,
    });
    return unwrap<PosOrder>(response);
  },

  readOrder: async (id: string, orderId: string): Promise<PosOrder> => {
    const response = await request.get({ entity: `/pos/${id}/orders/${orderId}` });
    return unwrap<PosOrder>(response);
  },

  updateOrderStatus: async (id: string, orderId: string, data: Record<string, unknown>): Promise<PosOrder> => {
    const response = await request.patch({ entity: `/pos/${id}/orders/${orderId}/status`, jsonData: data });
    return unwrap<PosOrder>(response);
  },

  updateOrderItemStatus: async (
    id: string,
    orderId: string,
    itemId: string,
    prepStatus: string
  ): Promise<PosOrder> => {
    const response = await request.patch({
      entity: `/pos/${id}/orders/${orderId}/items/${itemId}`,
      jsonData: { prepStatus },
    });
    return unwrap<PosOrder>(response);
  },

  cancelOrder: async (id: string, orderId: string): Promise<PosOrder> => {
    const response = await request.post({ entity: `/pos/${id}/orders/${orderId}/cancel`, jsonData: {} });
    return unwrap<PosOrder>(response);
  },

  processSale: async (id: string, payload: SalePayload): Promise<{
    invoice?: { _id: string; number?: number };
    order?: PosOrder;
    change?: number;
    paidTotal?: number;
    paymentStatus?: string;
    rewardDiscount?: number;
    deduplicated?: boolean;
    loyalty?: PosLoyalty;
  }> => {
    const response = await request.post({
      entity: `/pos/${id}/process-sale`,
      jsonData: payload as unknown as Record<string, unknown>,
    });
    return unwrap(response);
  },

  getKds: async (id: string, station = 'all'): Promise<PosOrder[]> => {
    const response = await request.get({ entity: `/pos/${id}/kds?station=${station}` });
    return unwrap<PosOrder[]>(response);
  },

  listShifts: async (id: string): Promise<PosShift[]> => {
    const response = await request.get({ entity: `/pos/${id}/shifts` });
    return unwrap<PosShift[]>(response);
  },

  openShift: async (id: string, openingFloat: number, notes = ''): Promise<PosShift> => {
    const response = await request.post({
      entity: `/pos/${id}/shifts/open`,
      jsonData: { openingFloat, notes },
    });
    return unwrap<PosShift>(response);
  },

  closeShift: async (id: string, shiftId: string, closingCash: number, notes = ''): Promise<PosShift> => {
    const response = await request.post({
      entity: `/pos/${id}/shifts/${shiftId}/close`,
      jsonData: { closingCash, notes },
    });
    return unwrap<PosShift>(response);
  },

  getShiftReport: async (id: string): Promise<{ openShift: PosShift | null; live: Record<string, number> }> => {
    const response = await request.get({ entity: `/pos/${id}/shift-report` });
    return unwrap(response);
  },

  lookupCustomer: async (id: string, q: string): Promise<{
    loyalty: PosLoyalty | null;
    client: PosClientSummary | null;
    clients?: PosClientSummary[];
    recentOrders: PosOrder[];
  }> => {
    const response = await request.get({ entity: `/pos/${id}/customer-lookup?q=${encodeURIComponent(q)}` });
    return unwrap(response);
  },

  getAnalytics: async (id: string, from?: string, to?: string): Promise<PosAnalytics> => {
    const query = [from ? `from=${from}` : '', to ? `to=${to}` : ''].filter(Boolean).join('&');
    const response = await request.get({ entity: `/pos/${id}/analytics${query ? `?${query}` : ''}` });
    return unwrap<PosAnalytics>(response);
  },
};
