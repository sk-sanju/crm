import React from 'react';
import { Button, Drawer, Empty, List, Popconfirm, Space, Tag, Typography } from 'antd';
import { DeleteOutlined, PlayCircleOutlined } from '@ant-design/icons';
import type { PosOrder } from '../types';
import { formatMoney, formatPosDateTime, orderTypeLabel } from '../utils';

const { Text } = Typography;

interface HeldOrdersDrawerProps {
  open: boolean;
  orders: PosOrder[];
  currency: string;
  onClose: () => void;
  onResume: (order: PosOrder) => void;
  onCancel: (order: PosOrder) => void;
}

const HeldOrdersDrawer: React.FC<HeldOrdersDrawerProps> = ({ open, orders, currency, onClose, onResume, onCancel }) => {
  return (
    <Drawer title="Held orders" placement="right" open={open} onClose={onClose} width={460} styles={{ wrapper: { maxWidth: '100vw' } }}>
      {orders.length === 0 ? (
        <Empty description="No held orders" />
      ) : (
        <List
          dataSource={orders}
          renderItem={(order) => (
            <List.Item
              actions={[
                <Button key="resume" type="primary" size="small" icon={<PlayCircleOutlined />} onClick={() => onResume(order)}>
                  Resume
                </Button>,
                <Popconfirm key="cancel" title="Cancel this order?" onConfirm={() => onCancel(order)} okText="Yes" cancelText="No">
                  <Button size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>,
              ]}
            >
              <List.Item.Meta
                title={
                  <Space>
                    <Text strong>#{order.orderNumber || '—'}</Text>
                    <Tag color="blue">{orderTypeLabel(order.orderType)}</Tag>
                    {typeof order.table === 'object' && order.table?.name ? <Tag>{order.table.name}</Tag> : null}
                  </Space>
                }
                description={
                  <div style={{ fontSize: 12 }}>
                    <div>
                      {order.customer?.name || 'Walk-in'} · {(order.items || []).length} items
                    </div>
                    <div>{order.created ? formatPosDateTime(order.created) : ''}</div>
                  </div>
                }
              />
              <Text strong style={{ color: '#165DFF' }}>
                {formatMoney(order.total || 0, currency)}
              </Text>
            </List.Item>
          )}
        />
      )}
    </Drawer>
  );
};

export default HeldOrdersDrawer;
