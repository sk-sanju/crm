import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Divider, Modal, Popconfirm, Space, Tag, Table, Tooltip, Typography } from 'antd';
import type { ColumnType } from 'antd/es/table';
import { DeleteOutlined, FilePdfOutlined, FileTextOutlined, ReloadOutlined } from '@ant-design/icons';
import { downloadPdfDocument } from '@/request';
import type { PosOrder } from '../types';
import { formatMoney, formatPosDateTime, orderTypeLabel } from '../utils';

const { Text, Title } = Typography;

interface OrderDetailModalProps {
  open: boolean;
  order: PosOrder | null;
  currency: string;
  onClose: () => void;
  onEdit: (order: PosOrder) => void;
  onCancel: (order: PosOrder) => void;
}

const getColumns = (currency: string): ColumnType<any>[] => [
  {
    title: 'Item',
    dataIndex: 'itemName',
    key: 'itemName',
    render: (text: string, record: any) => (
      <div>
        <Space wrap size={4}>
          <Text strong>{text}</Text>
          {record.note ? <Tag style={{ fontSize: 10 }}>{record.note}</Tag> : null}
        </Space>
        {record.modifiersText ? (
          <div style={{ fontSize: 11, color: '#8c8c8c' }}>{record.modifiersText}</div>
        ) : null}
      </div>
    ),
  },
  {
    title: 'Qty',
    dataIndex: 'quantity',
    key: 'quantity',
    align: 'center',
  },
  {
    title: 'Price',
    dataIndex: 'price',
    key: 'price',
    align: 'right',
    render: (price: number) => formatMoney(Number(price) || 0, currency),
  },
  {
    title: 'Total',
    dataIndex: 'total',
    key: 'total',
    align: 'right',
    render: (total: number) => formatMoney(Number(total) || 0, currency),
  },
  {
    title: 'Status',
    dataIndex: 'prepStatus',
    key: 'prepStatus',
    align: 'center',
    render: (status: string) => <Tag color="blue">{status || 'pending'}</Tag>,
  },
];

const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  open,
  order,
  currency,
  onClose,
  onEdit,
  onCancel,
}) => {
  const navigate = useNavigate();
  const canEdit = Boolean(order) && order?.status !== 'cancelled';
  const invoiceId =
    typeof order?.invoice === 'string' ? order.invoice : order?.invoice?._id;
  const items = (order?.items || []).map((item, index) => ({
    key: item._id || `item-${index}`,
    itemName: item.itemName,
    quantity: item.quantity,
    price: Number(item.price ?? item.basePrice),
    total: Number(item.total),
    note: item.note,
    modifiersText: (item.modifiers || [])
      .map((m) => `${m.group || ''}: ${m.option || ''}`.trim())
      .filter(Boolean)
      .join(' · '),
    prepStatus: item.prepStatus || 'pending',
  }));

  const subTotal = Number(order?.subTotal) || 0;
  const serviceCharge = Number(order?.serviceCharge) || 0;
  const taxTotal = Number(order?.taxTotal) || 0;
  const discount = Number(order?.discount) || 0;
  const tip = Number(order?.tip) || 0;
  const grandTotal = Number(order?.total) || 0;

  return (
    <Modal
      open={open}
      title={null}
      onCancel={onClose}
      footer={null}
      width={640}
      destroyOnClose
    >
      <div style={{ padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Title level={4} style={{ margin: 0 }}>
            Order #{order?.orderNumber || '—'}
          </Title>
          <Space size={8}>
            <Tag color={order?.status === 'completed' ? 'green' : 'blue'}>
              {order?.status || '—'}
            </Tag>
            <Tag>{orderTypeLabel(order?.orderType || '')}</Tag>
          </Space>
        </div>

        <div style={{ marginBottom: 20, fontSize: 13, color: '#595959' }}>
          <Text strong>Customer:</Text>{' '}
          {order?.customer?.name || 'Walk-in'}
          {order?.customer?.phone ? ` · ${order.customer.phone}` : null}
          <br />
          <Text strong>Table:</Text>{' '}
          {typeof order?.table === 'object' && order.table?.name
            ? order.table.name
            : typeof order?.table === 'string'
              ? order.table
              : '—'}
          <br />
          <Text strong>Date:</Text>{' '}
          {order?.created ? formatPosDateTime(order.created) : '—'}
          <br />
          <Text strong>Payment status:</Text>{' '}
          {order?.paymentStatus || '—'}
        </div>

        <Divider style={{ marginBottom: 12 }} />
        <Title level={5} style={{ margin: '0 0 12px 0', color: '#595959' }}>
          Items ({items.length})
        </Title>
        <Table
          dataSource={items}
          columns={getColumns(currency)}
          rowKey="key"
          size="middle"
          pagination={false}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'No items' }}
        />

        <Divider style={{ margin: '20px 0 12px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, fontSize: 13 }}>
          <Text>Subtotal:</Text>
          <Text strong style={{ marginLeft: 8 }}>{formatMoney(subTotal, currency)}</Text>
        </div>
        {serviceCharge > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, fontSize: 13 }}>
            <Text>Service charge:</Text>
            <Text strong style={{ marginLeft: 8 }}>{formatMoney(serviceCharge, currency)}</Text>
          </div>
        )}
        {taxTotal > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, fontSize: 13 }}>
            <Text>Tax:</Text>
            <Text strong style={{ marginLeft: 8 }}>{formatMoney(taxTotal, currency)}</Text>
          </div>
        )}
        {discount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, fontSize: 13 }}>
            <Text>Discount:</Text>
            <Text strong style={{ marginLeft: 8, color: '#cf1322' }}>- {formatMoney(discount, currency)}</Text>
          </div>
        )}
        {tip > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, fontSize: 13 }}>
            <Text>Tip:</Text>
            <Text strong style={{ marginLeft: 8 }}>{formatMoney(tip, currency)}</Text>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8, paddingTop: 12, borderTop: '1px dashed #d9d9d9' }}>
          <Text strong style={{ fontSize: 16 }}>Total:</Text>
          <Text strong style={{ marginLeft: 8, fontSize: 18, color: '#165DFF' }}>
            {formatMoney(grandTotal, currency)}
          </Text>
        </div>
        {(order?.payments || []).length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6, fontSize: 12, color: '#8c8c8c' }}>
            <span>
              Payments:{' '}
              {(order?.payments || [])
                .map((p) => `${p.method === 'mobile' ? 'UPI / Mobile' : p.method} ${formatMoney(Number(p.amount) || 0, currency)}`)
                .join(' · ')}
            </span>
          </div>
        )}
      </div>

      <div style={{ padding: '16px 24px', display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 10, background: '#fafafa', borderTop: '1px solid #f0f0f0' }}>
        <Button onClick={onClose}>Close</Button>
        {invoiceId && (
          <>
            <Button
              icon={<FileTextOutlined />}
              onClick={() => {
                onClose();
                navigate(`/invoice/read/${invoiceId}`);
              }}
            >
              View Invoice
            </Button>
            <Button
              icon={<FilePdfOutlined />}
              onClick={() => {
                if (invoiceId) {
                  void downloadPdfDocument('invoice', invoiceId);
                }
              }}
            >
              Invoice PDF
            </Button>
          </>
        )}
        <Button
          icon={<ReloadOutlined />}
          onClick={() => canEdit && onEdit(order!)}
          disabled={!canEdit}
          style={{ background: '#1d2f57', color: '#fff', borderColor: '#2b3f6b' }}
        >
          {order?.status === 'completed' ? 'Reorder' : 'Edit order'}
        </Button>
        <Popconfirm
          title={order?.status === 'completed' ? 'Void this settled order & restore stock?' : 'Cancel this order?'}
          onConfirm={() => canEdit && onCancel(order!)}
          okText="Yes"
          cancelText="No"
          disabled={!canEdit}
        >
          <Tooltip title={order?.status === 'completed' ? 'Void sale' : 'Cancel order'}>
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={!canEdit}
            />
          </Tooltip>
        </Popconfirm>
      </div>
    </Modal>
  );
};

export default OrderDetailModal;
