import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Divider, Modal, Space, Tag, Typography } from 'antd';
import {
  CheckCircleFilled,
  FilePdfOutlined,
  FileTextOutlined,
  PlusOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import { downloadPdfDocument } from '@/request';
import type { PosLoyalty, PosOrder } from '../types';
import { formatMoney, formatPosDateTime, orderTypeLabel } from '../utils';

const { Text, Title } = Typography;

export interface SaleResult {
  invoice?: { _id: string; number?: number };
  order?: PosOrder;
  change?: number;
  paidTotal?: number;
  paymentStatus?: string;
  rewardDiscount?: number;
  loyalty?: PosLoyalty;
}

interface ReceiptModalProps {
  open: boolean;
  result: SaleResult | null;
  currency: string;
  posName: string;
  receiptFooter?: string;
  printReceipt?: boolean;
  companySettings?: Record<string, unknown> | null;
  onClose: () => void;
  onNewOrder: () => void;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function paymentMethodLabel(method?: string): string {
  if (method === 'mobile') return 'UPI / Mobile';
  if (method === 'card') return 'Card';
  if (method === 'cash') return 'Cash';
  return method || 'Other';
}

function buildReceiptHtml(
  result: SaleResult,
  currency: string,
  posName: string,
  footer?: string,
  companySettings?: Record<string, unknown> | null
): string {
  const order = result.order;
  const companyName = String(companySettings?.company_name || '').trim();
  const companyAddress = [
    companySettings?.company_address,
    companySettings?.company_state,
    companySettings?.company_country,
  ]
    .filter(Boolean)
    .join(', ');
  const companyPhone = String(companySettings?.company_phone || '').trim();
  const companyTaxId = String(companySettings?.company_tax_number || '').trim();

  const lines = (order?.items || [])
    .map((item) => {
      const modText = (item.modifiers || [])
        .map((m) => `${m.group || ''}: ${m.option || ''}`.trim())
        .filter(Boolean)
        .join(', ');
      const noteText = item.note ? `Note: ${item.note}` : '';
      const meta = [modText, noteText].filter(Boolean).join(' · ');
      return `<tr><td>${escapeHtml(item.quantity)}× ${escapeHtml(item.itemName)}${
        meta ? `<div style="font-size:10px;color:#555;padding-left:10px;">${escapeHtml(meta)}</div>` : ''
      }</td><td style="text-align:right">${escapeHtml(formatMoney(item.total, currency))}</td></tr>`;
    })
    .join('');

  const paymentLines = (order?.payments || [])
    .map(
      (p) =>
        `<tr><td>${escapeHtml(paymentMethodLabel(p.method))}${p.ref ? ` (${escapeHtml(p.ref)})` : ''}</td><td style="text-align:right">${escapeHtml(formatMoney(Number(p.amount) || 0, currency))}</td></tr>`
    )
    .join('');

  const tableText =
    typeof order?.table === 'object' && order.table?.name
      ? `Table: ${order.table.name}`
      : typeof order?.table === 'string' && order.table
        ? `Table: ${order.table}`
        : '';

  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt</title>
  <style>
    @page{size:80mm auto;margin:0;}
    @media print{html,body{width:80mm;max-width:80mm;margin:0;padding:0;}}
    html,body{margin:0 auto;padding:0;width:80mm;max-width:80mm;}
    body{font-family:ui-monospace,Menlo,monospace;font-size:12px;padding:4mm;box-sizing:border-box;color:#111;}
    h1{font-size:15px;text-align:center;margin:0 0 2px;}
    .muted{color:#555;text-align:center;margin:0 0 4px;font-size:11px;}
    .meta{border-top:1px dashed #999;border-bottom:1px dashed #999;padding:4px 0;margin:6px 0;font-size:11px;}
    table{width:100%;border-collapse:collapse;}
    td{padding:2px 0;vertical-align:top;}
    .tot{border-top:1px dashed #999;margin-top:6px;padding-top:6px;}
    .grand{font-weight:bold;font-size:13px;}
    .foot{text-align:center;margin-top:10px;color:#555;font-size:11px;}
  </style></head><body>
  ${companyName ? `<h1>${escapeHtml(companyName)}</h1><p class="muted">${escapeHtml(posName)}</p>` : `<h1>${escapeHtml(posName)}</h1>`}
  ${companyAddress ? `<p class="muted">${escapeHtml(companyAddress)}</p>` : ''}
  ${companyPhone ? `<p class="muted">Ph: ${escapeHtml(companyPhone)}</p>` : ''}
  ${companyTaxId ? `<p class="muted">GSTIN/Tax: ${escapeHtml(companyTaxId)}</p>` : ''}
  <div class="meta">
    <div>${order?.orderNumber ? `Order #${escapeHtml(order.orderNumber)}` : 'Receipt'}${result.invoice?.number ? ` · Inv #${escapeHtml(result.invoice.number)}` : ''}</div>
    <div>Date: ${escapeHtml(formatPosDateTime(order?.created))}</div>
    <div>Type: ${escapeHtml(orderTypeLabel(order?.orderType || ''))}${tableText ? ` · ${escapeHtml(tableText)}` : ''}</div>
    ${order?.customer?.name ? `<div>Customer: ${escapeHtml(order.customer.name)}${order.customer.phone ? ` (${escapeHtml(order.customer.phone)})` : ''}</div>` : ''}
  </div>
  <table>${lines}</table>
  <table class="tot">
    <tr><td>Subtotal</td><td style="text-align:right">${escapeHtml(formatMoney(order?.subTotal || 0, currency))}</td></tr>
    ${(order?.serviceCharge || 0) > 0 ? `<tr><td>Service Charge</td><td style="text-align:right">${escapeHtml(formatMoney(order?.serviceCharge || 0, currency))}</td></tr>` : ''}
    ${(order?.taxTotal || 0) > 0 ? `<tr><td>Tax${order?.taxRate ? ` (${escapeHtml(order.taxRate)}%)` : ''}</td><td style="text-align:right">${escapeHtml(formatMoney(order?.taxTotal || 0, currency))}</td></tr>` : ''}
    ${order?.discount ? `<tr><td>Discount</td><td style="text-align:right">-${escapeHtml(formatMoney(order.discount, currency))}</td></tr>` : ''}
    ${order?.tip ? `<tr><td>Tip</td><td style="text-align:right">${escapeHtml(formatMoney(order.tip, currency))}</td></tr>` : ''}
    <tr class="grand"><td>Total</td><td style="text-align:right">${escapeHtml(formatMoney(order?.total || 0, currency))}</td></tr>
  </table>
  ${paymentLines ? `<table class="tot">${paymentLines}<tr><td>Paid</td><td style="text-align:right">${escapeHtml(formatMoney(result.paidTotal ?? order?.paidTotal ?? order?.total ?? 0, currency))}</td></tr>${result.change ? `<tr><td>Change</td><td style="text-align:right">${escapeHtml(formatMoney(result.change, currency))}</td></tr>` : ''}</table>` : ''}
  ${footer ? `<p class="foot">${escapeHtml(footer)}</p>` : ''}
  </body></html>`;
}

const ReceiptModal: React.FC<ReceiptModalProps> = ({
  open,
  result,
  currency,
  posName,
  receiptFooter,
  printReceipt = true,
  companySettings,
  onClose,
  onNewOrder,
}) => {
  const navigate = useNavigate();
  const order = result?.order;
  const invoiceId =
    result?.invoice?._id ||
    (typeof order?.invoice === 'string' ? order.invoice : order?.invoice?._id);

  const handlePrint = React.useCallback(() => {
    if (!result) return;
    const html = buildReceiptHtml(result, currency, posName, receiptFooter, companySettings);
    // Hidden iframe: no popup window. The browser's print dialog is skipped
    // when Chrome/Edge runs with --kiosk-printing (default thermal printer).
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(frame);
    const doc = frame.contentWindow?.document;
    if (!doc || !frame.contentWindow) return;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 1000);
    }, 250);
  }, [result, currency, posName, receiptFooter, companySettings]);

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      width={440}
      title={null}
    >
      <div style={{ textAlign: 'center', paddingTop: 8 }}>
        <CheckCircleFilled style={{ fontSize: 56, color: '#52c41a' }} />
        <Title level={3} style={{ margin: '8px 0 0' }}>
          Payment complete
        </Title>
        <Text type="secondary">
          {orderTypeLabel(order?.orderType || '')}
          {order?.orderNumber ? ` · Order #${order.orderNumber}` : ''}
        </Text>

        {result?.change ? (
          <div style={{ marginTop: 12, background: '#f6ffed', border: '1px solid #b7eb8f', borderRadius: 10, padding: 12 }}>
            <Text type="secondary">Change due</Text>
            <div style={{ fontSize: 26, fontWeight: 700, color: '#389e0d' }}>{formatMoney(result.change, currency)}</div>
          </div>
        ) : null}

        <div style={{ textAlign: 'left', marginTop: 16, background: '#fafafa', borderRadius: 10, padding: 12 }}>
          <div style={{ fontSize: 11, color: '#8c8c8c', marginBottom: 8 }}>
            {formatPosDateTime(order?.created)}
            {result?.invoice?.number ? ` · Invoice #${result.invoice.number}` : ''}
            {order?.customer?.name ? ` · ${order.customer.name}` : ''}
          </div>
          {(order?.items || []).map((item, index) => (
            <div key={index} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
              <span>
                {item.quantity} × {item.itemName}
              </span>
              <span>{formatMoney(item.total, currency)}</span>
            </div>
          ))}
          <Divider style={{ margin: '8px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#595959' }}>
            <span>Subtotal</span>
            <span>{formatMoney(order?.subTotal || 0, currency)}</span>
          </div>
          {(order?.serviceCharge || 0) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#595959' }}>
              <span>Service charge</span>
              <span>{formatMoney(order?.serviceCharge || 0, currency)}</span>
            </div>
          )}
          {(order?.taxTotal || 0) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#595959' }}>
              <span>Tax {order?.taxRate ? `(${order.taxRate}%)` : ''}</span>
              <span>{formatMoney(order?.taxTotal || 0, currency)}</span>
            </div>
          )}
          {(order?.discount || 0) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#389e0d' }}>
              <span>Discount</span>
              <span>-{formatMoney(order?.discount || 0, currency)}</span>
            </div>
          )}
          {(order?.tip || 0) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#595959' }}>
              <span>Tip</span>
              <span>{formatMoney(order?.tip || 0, currency)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: 6 }}>
            <span>Total</span>
            <span>{formatMoney(order?.total || 0, currency)}</span>
          </div>
          {(order?.payments || []).length > 0 && (
            <div style={{ marginTop: 6, fontSize: 11, color: '#8c8c8c' }}>
              Paid via{' '}
              {(order?.payments || [])
                .map((p) => `${paymentMethodLabel(p.method)}: ${formatMoney(Number(p.amount) || 0, currency)}`)
                .join(' · ')}
            </div>
          )}
          {result?.loyalty ? (
            <div style={{ marginTop: 8 }}>
              <Tag color="gold">
                ⭐ {result.loyalty.stamps || 0}/{result.loyalty.rewardThreshold || 9} stamps
              </Tag>
              {result.loyalty.rewardsAvailable ? <Tag color="green">{result.loyalty.rewardsAvailable} reward ready</Tag> : null}
            </div>
          ) : null}
        </div>

        <Space direction="vertical" style={{ width: '100%', marginTop: 16 }}>
          {invoiceId && (
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                size="large"
                icon={<FileTextOutlined />}
                style={{ flex: 1, height: 48 }}
                onClick={() => {
                  onClose();
                  navigate(`/invoice/read/${invoiceId}`);
                }}
              >
                View Invoice
              </Button>
              <Button
                size="large"
                icon={<FilePdfOutlined />}
                style={{ flex: 1, height: 48 }}
                onClick={() => {
                  if (invoiceId) {
                    void downloadPdfDocument('invoice', invoiceId);
                  }
                }}
              >
                Invoice PDF
              </Button>
            </div>
          )}
          {printReceipt !== false && (
            <Button size="large" style={{ height: 52 }} icon={<PrinterOutlined />} block onClick={handlePrint}>
              Print receipt
            </Button>
          )}
          <Button type="primary" size="large" style={{ height: 56, fontSize: 17 }} icon={<PlusOutlined />} block onClick={onNewOrder}>
            Start new order
          </Button>
        </Space>
      </div>
    </Modal>
  );
};

export default ReceiptModal;
