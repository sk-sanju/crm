import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { backendDir, require } from './load-source.mjs';
import { startApp, validWizardPayload } from './setup/helpers/app.mjs';
import { disconnect, startPostgres } from './setup/helpers/pg.mjs';

let pg;
let app;
let token;

before(async () => {
  process.env.JWT_SECRET = 'test-secret';
  process.env.DATABASE = '';
  pg = await startPostgres();
  process.env.DATABASE_URL = pg.uri();
  app = await startApp();

  const payload = validWizardPayload();
  const setup = await app.request('POST', '/api/setup', { body: payload });
  assert.equal(setup.status, 200, setup.text);

  const login = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: payload.password },
  });
  assert.equal(login.status, 200, login.text);
  token = login.body.result.token;
});

after(async () => {
  await app.close();
  await disconnect();
  await pg.stop();
});

test('CRUD, stock, invoices, payments, quotes, sales orders, POS, dashboard, settings, and auth work end-to-end on PostgreSQL', async () => {
  // 1. Client CRUD + search + filter + listAll
  const clientRes = await app.request('POST', '/api/client/create', {
    token,
    body: { name: 'Acme Corp', email: 'acme@example.com', phone: '555-0100', country: 'US' },
  });
  assert.equal(clientRes.status, 200, clientRes.text);
  const clientId = clientRes.body.result._id;
  assert.ok(clientId);

  const clientList = await app.request('GET', '/api/client/list?fields=name&q=Acme', { token });
  assert.equal(clientList.status, 200);
  assert.equal(clientList.body.result.length, 1);

  const clientFilter = await app.request('GET', '/api/client/filter?filter=enabled&equal=true', { token });
  assert.equal(clientFilter.status, 200);
  assert.equal(clientFilter.body.result.length, 1);

  const clientUpdate = await app.request('PATCH', `/api/client/update/${clientId}`, {
    token,
    body: { phone: '555-0199', unknownIgnored: 'x' },
  });
  assert.equal(clientUpdate.status, 200, clientUpdate.text);
  assert.equal(clientUpdate.body.result.phone, '555-0199');

  // 2. Category + Product + InventoryStock
  const catRes = await app.request('POST', '/api/productcategory/create', {
    token,
    body: { name: 'Hardware', description: 'Tools' },
  });
  assert.equal(catRes.status, 200, catRes.text);
  const categoryId = catRes.body.result._id;

  const prodRes = await app.request('POST', '/api/product/create', {
    token,
    body: {
      name: 'Widget Pro',
      sku: 'WGT-100',
      category: categoryId,
      price: 50,
      costPrice: 20,
      stockQuantity: 10,
      minStock: 3,
      unit: 'pcs',
      taxRate: 10,
    },
  });
  assert.equal(prodRes.status, 200, prodRes.text);
  const productId = prodRes.body.result._id;
  assert.equal(prodRes.body.result.availableQuantity, 10);

  const stockAdd = await app.request('POST', '/api/inventorystock/create', {
    token,
    body: { product: productId, type: 'in', quantity: 5, unitCost: 20, notes: 'Restock' },
  });
  assert.equal(stockAdd.status, 200, stockAdd.text);

  const stockList = await app.request('GET', '/api/inventorystock/list?q=Widget&fields=product.name,product.sku', { token });
  assert.equal(stockList.status, 200, stockList.text);
  assert.equal(stockList.body.result.length, 1);
  assert.equal(stockList.body.result[0].product.name, 'Widget Pro');

  const stockSearch = await app.request('GET', '/api/inventorystock/search?q=WGT-100&fields=product.sku', { token });
  assert.equal(stockSearch.status, 200, stockSearch.text);
  assert.equal(stockSearch.body.result.length, 1);

  const prodSummary = await app.request('GET', '/api/product/summary', { token });
  assert.equal(prodSummary.status, 200, prodSummary.text);
  assert.equal(prodSummary.body.result.totalStockQuantity, 15);

  // 3. Invoice create (deducts stock) + update + summary + Payment create/update/remove
  const nowIso = new Date().toISOString();
  const expIso = new Date(Date.now() + 7 * 86400000).toISOString();
  const invRes = await app.request('POST', '/api/invoice/create', {
    token,
    body: {
      client: clientId,
      items: [{ product: productId, itemName: 'Widget Pro', quantity: 2, price: 50 }],
      taxRate: 10,
      discount: 0,
      status: 'sent',
      date: nowIso,
      expiredDate: expIso,
    },
  });
  assert.equal(invRes.status, 200, invRes.text);
  const invoiceId = invRes.body.result._id;
  assert.equal(invRes.body.result.subTotal, 100);
  assert.equal(invRes.body.result.taxTotal, 10);
  assert.equal(invRes.body.result.total, 110);

  const prodAfterInv = await app.request('GET', `/api/product/read/${productId}`, { token });
  assert.equal(prodAfterInv.body.result.stockQuantity, 13);

  const payRes = await app.request('POST', '/api/payment/create', {
    token,
    body: { client: clientId, invoice: invoiceId, amount: 50, number: 1, date: nowIso, ref: 'CASH-1' },
  });
  assert.equal(payRes.status, 200, payRes.text);
  const paymentId = payRes.body.result._id;

  const invRead = await app.request('GET', `/api/invoice/read/${invoiceId}`, { token });
  assert.equal(invRead.status, 200);
  assert.equal(invRead.body.result.credit, 50);
  assert.equal(invRead.body.result.paymentStatus, 'partially');
  assert.equal(invRead.body.result.createdBy.name, 'Jane Owner');

  const payUpdate = await app.request('PATCH', `/api/payment/update/${paymentId}`, {
    token,
    body: { amount: 110, number: 1, date: nowIso, ref: 'CASH-1' },
  });
  assert.equal(payUpdate.status, 200, payUpdate.text);

  const invReadPaid = await app.request('GET', `/api/invoice/read/${invoiceId}`, { token });
  assert.equal(invReadPaid.body.result.paymentStatus, 'paid');

  const paySummary = await app.request('GET', '/api/payment/summary', { token });
  assert.equal(paySummary.status, 200);
  assert.equal(paySummary.body.result.total, 110);

  const invSummary = await app.request('GET', '/api/invoice/summary', { token });
  assert.equal(invSummary.status, 200);
  assert.equal(invSummary.body.result.total, 110);

  const clientSummary = await app.request('GET', '/api/client/summary', { token });
  assert.equal(clientSummary.status, 200);
  assert.equal(clientSummary.body.result.active, 100);

  // 4. SalesOrder draft (reserves stock) -> convert to Invoice
  const soRes = await app.request('POST', '/api/salesorder/create', {
    token,
    body: {
      client: clientId,
      items: [{ product: { _id: productId, name: 'Widget Pro' }, itemName: 'Widget Pro', quantity: 3, price: 50 }],
      taxRate: 0,
      discount: 0,
      status: 'draft',
      date: nowIso,
      expiredDate: expIso,
    },
  });
  assert.equal(soRes.status, 200, soRes.text);
  const soId = soRes.body.result._id;

  const prodAfterSo = await app.request('GET', `/api/product/read/${productId}`, { token });
  assert.equal(prodAfterSo.body.result.reservedQuantity, 3);
  assert.equal(prodAfterSo.body.result.availableQuantity, 10);

  const convertSo = await app.request('GET', `/api/salesorder/convert/${soId}`, { token });
  assert.equal(convertSo.status, 200, convertSo.text);

  const prodAfterConvert = await app.request('GET', `/api/product/read/${productId}`, { token });
  assert.equal(prodAfterConvert.body.result.reservedQuantity, 0);
  assert.equal(prodAfterConvert.body.result.stockQuantity, 10);

  // 5. Quote, convert to Invoice, Lead, PaymentMode, Taxes
  const quoteRes = await app.request('POST', '/api/quote/create', {
    token,
    body: {
      client: clientId,
      items: [{ product: productId, itemName: 'Widget Pro', quantity: 1, price: 50, total: 50 }],
      taxRate: 10,
      status: 'sent',
      date: nowIso,
      expiredDate: expIso,
      number: 1,
      year: 2026,
    },
  });
  assert.equal(quoteRes.status, 200, quoteRes.text);
  const quoteId = quoteRes.body.result._id;

  const convertQuoteRes = await app.request('GET', `/api/quote/convert/${quoteId}`, { token });
  assert.equal(convertQuoteRes.status, 200, convertQuoteRes.text);
  assert.equal(convertQuoteRes.body.result.converted?.from, 'quote');
  assert.equal(convertQuoteRes.body.result.converted?.quote, quoteId);
  assert.equal(convertQuoteRes.body.result.subTotal, 50);
  assert.equal(convertQuoteRes.body.result.taxTotal, 5);
  assert.equal(convertQuoteRes.body.result.total, 55);

  const prodAfterQuoteConvert = await app.request('GET', `/api/product/read/${productId}`, { token });
  assert.equal(prodAfterQuoteConvert.body.result.stockQuantity, 9);

  const quoteAfterConvert = await app.request('GET', `/api/quote/read/${quoteId}`, { token });
  assert.equal(quoteAfterConvert.status, 200);
  assert.equal(quoteAfterConvert.body.result.status, 'accepted');
  assert.equal(quoteAfterConvert.body.result.convertedInvoice, convertQuoteRes.body.result._id);

  const convertQuoteAgainRes = await app.request('GET', `/api/quote/convert/${quoteId}`, { token });
  assert.equal(convertQuoteAgainRes.status, 400);

  const declinedQuoteRes = await app.request('POST', '/api/quote/create', {
    token,
    body: {
      client: clientId,
      items: [{ product: productId, itemName: 'Widget Pro', quantity: 1, price: 50, total: 50 }],
      taxRate: 0,
      status: 'declined',
      date: nowIso,
      expiredDate: expIso,
      number: 2,
      year: 2026,
    },
  });
  assert.equal(declinedQuoteRes.status, 200, declinedQuoteRes.text);
  const convertDeclinedRes = await app.request(
    'GET',
    `/api/quote/convert/${declinedQuoteRes.body.result._id}`,
    { token }
  );
  assert.equal(convertDeclinedRes.status, 400);

  const leadRes = await app.request('POST', '/api/lead/create', {
    token,
    body: { firstName: 'Sam', lastName: 'Prospect', status: 'interested' },
  });
  assert.equal(leadRes.status, 200, leadRes.text);
  assert.equal((await app.request('GET', '/api/lead/summary', { token })).body.result.interested, 1);

  const pmRes = await app.request('POST', '/api/paymentmode/create', {
    token,
    body: { name: 'Cash', description: 'Cash mode', isDefault: true },
  });
  assert.equal(pmRes.status, 200, pmRes.text);
  const paymentModeId = pmRes.body.result._id;

  const specialClientRes = await app.request('POST', '/api/client/create', {
    token,
    body: { name: 'Acme & Sons (USA)+1', email: 'special@example.com' },
  });
  assert.equal(specialClientRes.status, 200, specialClientRes.text);
  const specialClientId = specialClientRes.body.result._id;

  const searchNewest = await app.request('GET', '/api/client/search?q=&fields=name', { token });
  assert.equal(searchNewest.status, 200, searchNewest.text);
  assert.equal(searchNewest.body.result[0]._id, specialClientId);

  const searchSpecial = await app.request(
    'GET',
    `/api/client/search?q=${encodeURIComponent('(USA)+1')}&fields=name`,
    { token }
  );
  assert.equal(searchSpecial.status, 200, searchSpecial.text);
  assert.equal(searchSpecial.body.result.length, 1);

  const soStringIdsRes = await app.request('POST', '/api/salesorder/create', {
    token,
    body: {
      client: specialClientId,
      items: [{ product: productId, itemName: 'Widget Pro', quantity: 1, price: 50, total: 50 }],
      taxRate: 10,
      discount: 0,
      status: 'draft',
      date: nowIso,
      expiredDate: expIso,
    },
  });
  assert.equal(soStringIdsRes.status, 200, soStringIdsRes.text);
  assert.equal(soStringIdsRes.body.result.client?._id, specialClientId);

  const extraInvRes = await app.request('POST', '/api/invoice/create', {
    token,
    body: {
      client: specialClientId,
      items: [{ product: productId, itemName: 'Widget Pro', quantity: 1, price: 50 }],
      taxRate: 0,
      discount: 0,
      status: 'sent',
      date: nowIso,
      expiredDate: expIso,
    },
  });
  assert.equal(extraInvRes.status, 200, extraInvRes.text);

  const payWithModeRes = await app.request('POST', '/api/payment/create', {
    token,
    body: {
      client: specialClientId,
      invoice: extraInvRes.body.result._id,
      paymentMode: paymentModeId,
      amount: 25,
      number: 2,
      date: nowIso,
      ref: 'PM-CHECK',
    },
  });
  assert.equal(payWithModeRes.status, 200, payWithModeRes.text);
  const payReadWithMode = await app.request('GET', `/api/payment/read/${payWithModeRes.body.result._id}`, { token });
  assert.equal(payReadWithMode.status, 200, payReadWithMode.text);
  assert.equal(payReadWithMode.body.result.paymentMode?._id, paymentModeId);
  assert.equal(payReadWithMode.body.result.paymentMode?.name, 'Cash');

  const taxRes = await app.request('POST', '/api/taxes/create', {
    token,
    body: { taxName: 'VAT', taxValue: 10, isDefault: true },
  });
  assert.equal(taxRes.status, 200, taxRes.text);

  // 6. POS full workflow (including subdocument .id() on order items)
  const posRes = await app.request('POST', '/api/pos/create', {
    token,
    body: { name: 'Main Cafe', type: 'coffee_shop' },
  });
  assert.equal(posRes.status, 200, posRes.text);
  const posId = posRes.body.result._id;

  const duplicatePosRes = await app.request('POST', '/api/pos/create', {
    token,
    body: { name: 'Second POS', type: 'retail' },
  });
  assert.equal(duplicatePosRes.status, 409, duplicatePosRes.text);
  assert.equal(duplicatePosRes.body.result._id, posId);

  const initRes = await app.request('POST', `/api/pos/${posId}/initialize-sample`, {
    token,
    body: { type: 'coffee_shop' },
  });
  assert.equal(initRes.status, 200, initRes.text);

  const uncatProdRes = await app.request('POST', '/api/product/create', {
    token,
    body: { name: 'Loose Screw', sku: 'SCR-1', price: 2, stockQuantity: 20, enabled: true },
  });
  assert.equal(uncatProdRes.status, 200, uncatProdRes.text);

  const menuRes = await app.request('GET', `/api/pos/${posId}/menu`, { token });
  assert.equal(menuRes.status, 200, menuRes.text);
  const menuProductId = menuRes.body.result.menu[0].products[0]._id;
  assert.ok(
    menuRes.body.result.menu.some(
      (cat) => cat._id === '__uncategorized__' && cat.products.some((p) => p._id === uncatProdRes.body.result._id)
    )
  );
  const tableId = menuRes.body.result.tables[0]._id;

  const shiftOpen = await app.request('POST', `/api/pos/${posId}/shifts/open`, {
    token,
    body: { openingFloat: 100 },
  });
  assert.equal(shiftOpen.status, 200, shiftOpen.text);
  const shiftId = shiftOpen.body.result._id;

  const kitchenOrder = await app.request('POST', `/api/pos/${posId}/orders/kitchen`, {
    token,
    body: { items: [{ productId: menuProductId, quantity: 1 }], orderType: 'dine_in', tableId },
  });
  assert.equal(kitchenOrder.status, 200, kitchenOrder.text);
  const orderId = kitchenOrder.body.result._id;
  const orderItemId = kitchenOrder.body.result.items[0]._id;

  const itemStatusRes = await app.request('PATCH', `/api/pos/${posId}/orders/${orderId}/items/${orderItemId}`, {
    token,
    body: { prepStatus: 'ready' },
  });
  assert.equal(itemStatusRes.status, 200, itemStatusRes.text);
  assert.equal(itemStatusRes.body.result.kitchenStatus, 'ready');

  const kdsRes = await app.request('GET', `/api/pos/${posId}/kds?station=barista`, { token });
  assert.equal(kdsRes.status, 200, kdsRes.text);

  const saleRes = await app.request('POST', `/api/pos/${posId}/process-sale`, {
    token,
    body: { orderId, paymentMethod: 'cash', cashTendered: 20, customerPhone: '555-7777', customerName: 'Walk In' },
  });
  assert.equal(saleRes.status, 200, saleRes.text);
  assert.ok(saleRes.body.result.loyalty);

  const analyticsRes = await app.request('GET', `/api/pos/${posId}/analytics`, { token });
  assert.equal(analyticsRes.status, 200, analyticsRes.text);
  assert.equal(analyticsRes.body.result.orderCount, 1);

  const shiftClose = await app.request('POST', `/api/pos/${posId}/shifts/${shiftId}/close`, {
    token,
    body: { closingCash: 100 + saleRes.body.result.order.total },
  });
  assert.equal(shiftClose.status, 200, shiftClose.text);
  assert.equal(shiftClose.body.result.status, 'closed');

  // 6a-ext. Extended POS workflow checks: config merge, held update, served table lock, phantom change, idempotency, cancel stock restore, regex safety
  const configPatch = await app.request('PATCH', `/api/pos/update/${posId}`, {
    token,
    body: { config: { serviceChargeRate: 5 } },
  });
  assert.equal(configPatch.status, 200, configPatch.text);
  assert.equal(configPatch.body.result.config.serviceChargeRate, 5);
  assert.equal(configPatch.body.result.config.taxRate, 8.5);

  const shift2Res = await app.request('POST', `/api/pos/${posId}/shifts/open`, {
    token,
    body: { openingFloat: 50 },
  });
  assert.equal(shift2Res.status, 200, shift2Res.text);
  const shift2Id = shift2Res.body.result._id;

  const heldCreate = await app.request('POST', `/api/pos/${posId}/orders`, {
    token,
    body: { items: [{ productId: uncatProdRes.body.result._id, quantity: 1 }], orderType: 'dine_in', tableId },
  });
  assert.equal(heldCreate.status, 200, heldCreate.text);
  const heldOrderId = heldCreate.body.result._id;
  const heldOrderNum = heldCreate.body.result.orderNumber;

  const heldUpdate = await app.request('POST', `/api/pos/${posId}/orders`, {
    token,
    body: {
      orderId: heldOrderId,
      items: [{ productId: uncatProdRes.body.result._id, quantity: 2 }],
      orderType: 'dine_in',
      tableId,
    },
  });
  assert.equal(heldUpdate.status, 200, heldUpdate.text);
  assert.equal(heldUpdate.body.result._id, heldOrderId);
  assert.equal(heldUpdate.body.result.orderNumber, heldOrderNum);
  assert.equal(heldUpdate.body.result.items[0].quantity, 2);

  // Marking dine-in order 'served' must keep table occupied until payment completion
  const servedRes = await app.request('PATCH', `/api/pos/${posId}/orders/${heldOrderId}/status`, {
    token,
    body: { status: 'served' },
  });
  assert.equal(servedRes.status, 200, servedRes.text);
  const tablesMid = await app.request('GET', `/api/pos/${posId}/tables`, { token });
  assert.equal(tablesMid.status, 200, tablesMid.text);
  assert.equal(tablesMid.body.result.find((t) => t._id === tableId)?.status, 'occupied');

  // Non-cash settlement must return change === 0 even if cashTendered was sent, and deduplicate by clientOrderKey
  const beforeVoidProd = await app.request('GET', `/api/product/read/${uncatProdRes.body.result._id}`, { token });
  const stockBeforeCard = beforeVoidProd.body.result.stockQuantity;

  const cardSalePayload = {
    orderId: heldOrderId,
    paymentMethod: 'card',
    cashTendered: 500,
    clientOrderKey: 'offline-key-123',
    discount: 0.5,
  };
  const cardSale = await app.request('POST', `/api/pos/${posId}/process-sale`, {
    token,
    body: cardSalePayload,
  });
  assert.equal(cardSale.status, 200, cardSale.text);
  assert.equal(cardSale.body.result.change, 0);

  const dupSale = await app.request('POST', `/api/pos/${posId}/process-sale`, {
    token,
    body: cardSalePayload,
  });
  assert.equal(dupSale.status, 200, dupSale.text);
  assert.equal(dupSale.body.result.deduplicated, true);

  // Voiding completed sale must restore deducted stock and cancel its invoice
  const voidRes = await app.request('POST', `/api/pos/${posId}/orders/${heldOrderId}/cancel`, { token });
  assert.equal(voidRes.status, 200, voidRes.text);
  assert.equal(voidRes.body.result.status, 'cancelled');

  const afterVoidProd = await app.request('GET', `/api/product/read/${uncatProdRes.body.result._id}`, { token });
  assert.equal(afterVoidProd.body.result.stockQuantity, stockBeforeCard);

  // Customer lookup must safely escape special regex characters like +91
  const regexSafeLookup = await app.request('GET', `/api/pos/${posId}/customer-lookup?q=%2B91(555)`, { token });
  assert.equal(regexSafeLookup.status, 200, regexSafeLookup.text);

  // Paid order sent straight from checkout must enter Production (KDS) and preserve completed status when served
  const directPaidRes = await app.request('POST', `/api/pos/${posId}/process-sale`, {
    token,
    body: {
      items: [{ productId: menuProductId, quantity: 1 }],
      orderType: 'takeaway',
      paymentMethod: 'card',
    },
  });
  assert.equal(directPaidRes.status, 200, directPaidRes.text);
  const directOrderId = directPaidRes.body.result.order._id;
  assert.equal(directPaidRes.body.result.order.status, 'completed');
  assert.equal(directPaidRes.body.result.order.kitchenStatus, 'pending');

  const kdsAfterPay = await app.request('GET', `/api/pos/${posId}/kds`, { token });
  assert.equal(kdsAfterPay.status, 200, kdsAfterPay.text);
  assert.ok(kdsAfterPay.body.result.some((entry) => entry._id === directOrderId));

  const prodServedRes = await app.request('PATCH', `/api/pos/${posId}/orders/${directOrderId}/status`, {
    token,
    body: { kitchenStatus: 'served' },
  });
  assert.equal(prodServedRes.status, 200, prodServedRes.text);
  assert.equal(prodServedRes.body.result.status, 'completed');
  assert.equal(prodServedRes.body.result.kitchenStatus, 'served');

  const kdsAfterServed = await app.request('GET', `/api/pos/${posId}/kds`, { token });
  assert.equal(kdsAfterServed.status, 200, kdsAfterServed.text);
  assert.equal(kdsAfterServed.body.result.some((entry) => entry._id === directOrderId), false);

  // Draft hold with reserveTable: false must keep table available; paid dine-in occupies during Production and releases once served
  const draftHoldRes = await app.request('POST', `/api/pos/${posId}/orders`, {
    token,
    body: {
      items: [{ productId: menuProductId, quantity: 1 }],
      orderType: 'dine_in',
      tableId,
      reserveTable: false,
    },
  });
  assert.equal(draftHoldRes.status, 200, draftHoldRes.text);
  const tablesAfterDraft = await app.request('GET', `/api/pos/${posId}/tables`, { token });
  assert.equal(tablesAfterDraft.body.result.find((t) => t._id === tableId)?.status, 'available');

  const dineInPaidRes = await app.request('POST', `/api/pos/${posId}/process-sale`, {
    token,
    body: {
      items: [{ productId: menuProductId, quantity: 1 }],
      orderType: 'dine_in',
      tableId,
      paymentMethod: 'card',
    },
  });
  assert.equal(dineInPaidRes.status, 200, dineInPaidRes.text);
  const dineInPaidId = dineInPaidRes.body.result.order._id;
  const tablesDuringProd = await app.request('GET', `/api/pos/${posId}/tables`, { token });
  assert.equal(tablesDuringProd.body.result.find((t) => t._id === tableId)?.status, 'occupied');

  const serveDineInPaid = await app.request('PATCH', `/api/pos/${posId}/orders/${dineInPaidId}/status`, {
    token,
    body: { kitchenStatus: 'served' },
  });
  assert.equal(serveDineInPaid.status, 200, serveDineInPaid.text);
  assert.equal(serveDineInPaid.body.result.status, 'completed');

  const tablesAfterServe = await app.request('GET', `/api/pos/${posId}/tables`, { token });
  assert.equal(tablesAfterServe.body.result.find((t) => t._id === tableId)?.status, 'available');

  // Restore serviceChargeRate back to 0 and close second shift cleanly
  await app.request('PATCH', `/api/pos/update/${posId}`, {
    token,
    body: { config: { serviceChargeRate: 0 } },
  });
  const shift2Close = await app.request('POST', `/api/pos/${posId}/shifts/${shift2Id}/close`, {
    token,
    body: { closingCash: 50 },
  });
  assert.equal(shift2Close.status, 200, shift2Close.text);

  // 6b. Retail Customer vs Wholesale Customer segmentation
  const wholesaleRes = await app.request('POST', '/api/client/create', {
    token,
    body: { name: 'Wholesale Depot', customerType: 'wholesale', country: 'India' },
  });
  assert.equal(wholesaleRes.status, 200, wholesaleRes.text);
  const wholesaleId = wholesaleRes.body.result._id;
  assert.equal(wholesaleRes.body.result.customerType, 'wholesale');

  const retailList = await app.request('GET', '/api/client/list?filter=customerType&equal=retail', { token });
  assert.equal(retailList.status, 200, retailList.text);
  assert.ok(retailList.body.result.some((c) => c._id === clientId));
  assert.ok(!retailList.body.result.some((c) => c._id === wholesaleId));

  const wholesaleList = await app.request('GET', '/api/client/list?filter=customerType&equal=wholesale', { token });
  assert.equal(wholesaleList.status, 200, wholesaleList.text);
  assert.equal(wholesaleList.body.result.length, 1);
  assert.equal(wholesaleList.body.result[0]._id, wholesaleId);

  const retailSearchWholesale = await app.request(
    'GET',
    '/api/client/search?q=Wholesale&fields=name&filter=customerType&equal=retail',
    { token }
  );
  assert.equal(retailSearchWholesale.body.result.length, 0);

  const wholesaleSearch = await app.request(
    'GET',
    '/api/client/search?q=Wholesale&fields=name&filter=customerType&equal=wholesale',
    { token }
  );
  assert.equal(wholesaleSearch.status, 200, wholesaleSearch.text);
  assert.equal(wholesaleSearch.body.result[0]._id, wholesaleId);

  // 6c. Lead -> Retail/Wholesale Customer lifecycle (status sync + manual convert)
  const coldLeadRes = await app.request('POST', '/api/lead/create', {
    token,
    body: { firstName: 'Kiran', lastName: 'Traders', company: 'Kiran Traders', status: 'new', buyerType: 'wholesale' },
  });
  assert.equal(coldLeadRes.status, 200, coldLeadRes.text);
  assert.equal(coldLeadRes.body.result.converted, false);
  assert.equal(coldLeadRes.body.customer, null);

  const warmLeadRes = await app.request('PATCH', `/api/lead/update/${coldLeadRes.body.result._id}`, {
    token,
    body: { status: 'interested' },
  });
  assert.equal(warmLeadRes.status, 200, warmLeadRes.text);
  assert.equal(warmLeadRes.body.result.converted, true);
  assert.equal(warmLeadRes.body.customer.customerType, 'wholesale');
  assert.equal(warmLeadRes.body.customer.name, 'Kiran Traders');

  const purchasedRetailLeadRes = await app.request('POST', '/api/lead/create', {
    token,
    body: { firstName: 'Anita', lastName: 'Verma', status: 'purchased' },
  });
  assert.equal(purchasedRetailLeadRes.status, 200, purchasedRetailLeadRes.text);
  assert.equal(purchasedRetailLeadRes.body.result.converted, true);
  assert.equal(purchasedRetailLeadRes.body.customer.customerType, 'retail');

  const retailClientsAfterLead = await app.request('GET', '/api/client/list?filter=customerType&equal=retail', { token });
  assert.ok(retailClientsAfterLead.body.result.some((c) => c._id === purchasedRetailLeadRes.body.customer._id));

  const manualConvertLeadRes = await app.request('POST', '/api/lead/create', {
    token,
    body: { firstName: 'Mohan', lastName: 'Distributors', company: 'Mohan Corp', status: 'reached' },
  });
  assert.equal(manualConvertLeadRes.status, 200, manualConvertLeadRes.text);
  const convertedBulk = await app.request(
    'POST',
    `/api/lead/convert/${manualConvertLeadRes.body.result._id}`,
    { token, body: { buyerType: 'wholesale' } }
  );
  assert.equal(convertedBulk.status, 200, convertedBulk.text);
  assert.equal(convertedBulk.body.result.client.customerType, 'wholesale');
  assert.equal(convertedBulk.body.result.lead.status, 'interested');

  const leadSummaryAfter = await app.request('GET', '/api/lead/summary', { token });
  assert.equal(leadSummaryAfter.status, 200);
  assert.equal(leadSummaryAfter.body.result.purchased, 1);

  // 6d. Product stockQuantity update creates an InventoryStock audit entry
  const auditProdCreate = await app.request('POST', '/api/product/create', {
    token,
    body: { name: 'Audit Tea Pack', sku: 'TEA-AUDIT', price: 120, costPrice: 80, stockQuantity: 10 },
  });
  assert.equal(auditProdCreate.status, 200, auditProdCreate.text);
  const auditProdId = auditProdCreate.body.result._id;

  const auditStockUp = await app.request('PATCH', `/api/product/update/${auditProdId}`, {
    token,
    body: { stockQuantity: 25 },
  });
  assert.equal(auditStockUp.status, 200, auditStockUp.text);
  assert.equal(auditStockUp.body.result.stockQuantity, 25);

  const auditStockDown = await app.request('PATCH', `/api/product/update/${auditProdId}`, {
    token,
    body: { stockQuantity: 20 },
  });
  assert.equal(auditStockDown.status, 200, auditStockDown.text);
  assert.equal(auditStockDown.body.result.stockQuantity, 20);

  // Price-only edit must not create an extra stock movement.
  const priceOnlyEdit = await app.request('PATCH', `/api/product/update/${auditProdId}`, {
    token,
    body: { price: 130 },
  });
  assert.equal(priceOnlyEdit.status, 200, priceOnlyEdit.text);

  const auditListRes = await app.request(
    'GET',
    '/api/inventorystock/list?q=Audit%20Tea%20Pack&fields=product.name,product.sku',
    { token }
  );
  assert.equal(auditListRes.status, 200, auditListRes.text);
  assert.equal(auditListRes.body.result.length, 2);
  const auditTypes = auditListRes.body.result.map((entry) => ({
    type: entry.type,
    quantity: entry.quantity,
    referenceModel: entry.referenceModel,
  }));
  assert.ok(auditTypes.some((e) => e.type === 'in' && e.quantity === 15 && e.referenceModel === 'Product'));
  assert.ok(auditTypes.some((e) => e.type === 'out' && e.quantity === 5 && e.referenceModel === 'Product'));

  // 7. Dashboard endpoints
  for (const path of [
    '/api/dashboard/overview',
    '/api/dashboard/revenue-chart',
    '/api/dashboard/top-products',
    '/api/dashboard/low-stock',
    '/api/dashboard/inventory-valuation',
    '/api/dashboard/payment-breakdown',
    '/api/dashboard/top-customers',
  ]) {
    const dash = await app.request('GET', path, { token });
    assert.equal(dash.status, 200, `${path} failed: ${dash.text}`);
  }

  // 8. Settings endpoints + profile update + logout invalidation
  const updateSetting = await app.request('PATCH', '/api/setting/updateBySettingKey/company_name', {
    token,
    body: { settingValue: 'Acme PG Corp' },
  });
  assert.equal(updateSetting.status, 200, updateSetting.text);
  assert.equal(updateSetting.body.result.settingValue, 'Acme PG Corp');

  const bulkSetting = await app.request('PATCH', '/api/setting/updateManySetting', {
    token,
    body: { settings: [{ settingKey: 'company_name', settingValue: 'Acme PG Bulk' }] },
  });
  assert.equal(bulkSetting.status, 200, bulkSetting.text);

  const logoUpdate = await app.request('PATCH', '/api/setting/updateBySettingKey/company_logo', {
    token,
    body: { settingValue: 'https://i.img402.dev/custom-logo.png' },
  });
  assert.equal(logoUpdate.status, 200, logoUpdate.text);

  const statusAfterLogo = await app.request('GET', '/api/setup/status');
  assert.equal(statusAfterLogo.status, 200, statusAfterLogo.text);
  assert.equal(statusAfterLogo.body.result.companyLogo, 'https://i.img402.dev/custom-logo.png');
  assert.equal(statusAfterLogo.body.result.companyName, 'Acme PG Bulk');

  const adminId = (await app.request('GET', '/api/invoice/read/' + invoiceId, { token })).body.result.createdBy._id;
  const adminReadRes = await app.request('GET', `/api/admin/read/${adminId}`, { token });
  assert.equal(adminReadRes.status, 200, adminReadRes.text);
  assert.equal(adminReadRes.body.result.email, 'jane@example.com');

  const pwRes = await app.request('PATCH', '/api/admin/profile/password', {
    token,
    body: {
      currentPassword: validWizardPayload().password,
      password: 'NewSecret123',
      passwordCheck: 'NewSecret123',
    },
  });
  assert.equal(pwRes.status, 200, pwRes.text);

  const logoutRes = await app.request('POST', '/api/logout', { token });
  assert.equal(logoutRes.status, 200, logoutRes.text);

  const afterLogout = await app.request('GET', '/api/setting/listAll', { token });
  assert.equal(afterLogout.status, 401);
});
