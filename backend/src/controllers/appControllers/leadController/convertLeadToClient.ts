const mongoose = require('@/db/pgOrm');

const CONVERTIBLE_STATUSES = new Set(['interested', 'purchased']);

export type CustomerSegment = 'retail' | 'wholesale';

/**
 * Resolves the buyer classification from explicit request fields or persisted
 * lead attributes, defaulting non-bulk buyers to `retail`.
 */
export function resolveLeadBuyerType(
  source: { buyerType?: unknown; isBulkBuyer?: unknown },
  fallback?: CustomerSegment
): CustomerSegment {
  if (source.buyerType === 'wholesale') return 'wholesale';
  if (source.buyerType === 'retail') return 'retail';
  if (typeof source.isBulkBuyer === 'boolean') {
    return source.isBulkBuyer ? 'wholesale' : 'retail';
  }
  return fallback || 'retail';
}

function buildClientPayload(lead: any, customerType: CustomerSegment) {
  const fullName = [lead.firstName, lead.lastName].filter(Boolean).join(' ').trim();
  const company = typeof lead.company === 'string' ? lead.company.trim() : '';
  const name =
    customerType === 'wholesale' && company
      ? fullName && fullName.toLowerCase() !== company.toLowerCase()
        ? `${company} (${fullName})`
        : company
      : fullName || company || 'Customer';

  return {
    name,
    phone: lead.phone || undefined,
    email: lead.email || undefined,
    address: lead.address || undefined,
    country: lead.country || undefined,
    customerType,
  };
}

/**
 * Automatically creates or updates the linked Retail/Wholesale Customer record
 * whenever a lead reaches `interested` or `purchased` (or when manually converted).
 */
export async function syncLeadCustomer(
  LeadModel: any,
  lead: any,
  options: { forceConvert?: boolean; customerType?: CustomerSegment } = {}
): Promise<{ lead: any; client: any | null }> {
  if (!lead) return { lead, client: null };

  const currentBuyerType = resolveLeadBuyerType({
    buyerType: lead.buyerType,
    isBulkBuyer: lead.isBulkBuyer,
  });
  const customerType = options.customerType ?? currentBuyerType;
  const shouldConvert = options.forceConvert || CONVERTIBLE_STATUSES.has(lead.status);

  if (!shouldConvert) {
    return { lead, client: null };
  }

  const ClientModel = mongoose.model('Client');
  const payload = buildClientPayload(lead, customerType);
  const existingClientId =
    lead.convertedClient && typeof lead.convertedClient === 'object'
      ? lead.convertedClient._id
      : lead.convertedClient;

  let clientDoc = existingClientId
    ? await ClientModel.findOne({ _id: existingClientId, removed: false }).exec()
    : null;

  const now = new Date();
  if (clientDoc) {
    clientDoc = await ClientModel.findOneAndUpdate(
      { _id: clientDoc._id, removed: false },
      { $set: { ...payload, updated: now } },
      { new: true, runValidators: true }
    ).exec();
  } else {
    clientDoc = await new ClientModel({
      ...payload,
      createdBy: lead.createdBy,
      removed: false,
      enabled: true,
      created: now,
      updated: now,
    }).save();
  }

  const nextStatus =
    options.forceConvert && !CONVERTIBLE_STATUSES.has(lead.status) ? 'interested' : lead.status;

  const updatedLead = await LeadModel.findOneAndUpdate(
    { _id: lead._id, removed: false },
    {
      $set: {
        status: nextStatus,
        buyerType: customerType,
        converted: true,
        convertedClient: clientDoc._id,
        convertedAt: lead.convertedAt || now,
        updated: now,
      },
    },
    { new: true, runValidators: true }
  ).exec();

  return { lead: updatedLead || lead, client: clientDoc };
}
