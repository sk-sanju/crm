import React from 'react';
import { Button, Divider, Empty, List, Popconfirm, Space, Tag, Typography } from 'antd';
import {
  DeleteOutlined,
  EditOutlined,
  MinusOutlined,
  PlusOutlined,
  ReloadOutlined,
  ShoppingCartOutlined,
  PauseCircleOutlined,
} from '@ant-design/icons';
import type { CartItem, PosLoyalty } from '../types';
import type { CartTotals } from '../utils';
import { cartCount, formatMoney, modifierSummary, orderTypeLabel } from '../utils';

const { Text } = Typography;

interface CartPanelProps {
  cart: CartItem[];
  totals: CartTotals;
  currency: string;
  orderType: string;
  posType?: string;
  tableLabel?: string;
  customerLabel?: string;
  loyalty?: PosLoyalty | null;
  onInc: (item: CartItem) => void;
  onDec: (item: CartItem) => void;
  onRemove: (item: CartItem) => void;
  onEdit: (item: CartItem) => void;
  onClear: () => void;
  onCheckout: () => void;
  onHold?: () => void;
  sentToKitchen?: boolean;
  onUnsend?: () => void;
  processing?: boolean;
  compact?: boolean;
}

function itemThumbnailFallback(name: string, posType?: string): string {
  const lower = name.toLowerCase();
  if (/pizza|margherita|pepperoni/.test(lower)) return '🍕';
  if (/coffee|latte|espresso|cappuccino|mocha|americano/.test(lower)) return '☕';
  if (/tea|chai/.test(lower)) return '🍵';
  if (/croissant|muffin|pastry|cake|tiramisu/.test(lower)) return '🥐';
  if (/cola|sprite|water|drink/.test(lower)) return '🥤';
  if (posType === 'pizza') return '🍕';
  if (posType === 'coffee_shop') return '☕';
  if (posType === 'restaurant') return '🍽️';
  return '🛍️';
}

const CartPanel: React.FC<CartPanelProps> = ({
  cart,
  totals,
  currency,
  orderType,
  posType,
  tableLabel,
  customerLabel,
  loyalty,
  onInc,
  onDec,
  onRemove,
  onEdit,
  onClear,
  onCheckout,
  onHold,
  sentToKitchen,
  onUnsend,
  processing,
  compact,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      <div
        style={{
          padding: '14px 16px',
          borderBottom: '1px solid #f0f0f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <Text strong style={{ fontSize: 15 }}>
            Order · {cartCount(cart)}
          </Text>
          <div style={{ fontSize: 12, color: '#8c8c8c' }}>
            {orderTypeLabel(orderType)}
            {tableLabel ? ` · ${tableLabel}` : ''}
            {customerLabel ? ` · ${customerLabel}` : ''}
          </div>
        </div>
        {cart.length > 0 && (
          <Popconfirm title="Clear the whole cart?" onConfirm={onClear} okText="Yes" cancelText="No">
            <Button type="text" danger size="large" icon={<DeleteOutlined />}>
              Clear
            </Button>
          </Popconfirm>
        )}
      </div>

      {loyalty && (loyalty.stamps || loyalty.rewardsAvailable) ? (
        <div style={{ padding: '8px 16px', background: '#fff7e6', borderBottom: '1px solid #ffe7ba', fontSize: 12 }}>
          ⭐ {loyalty.name || 'Customer'} · {loyalty.stamps || 0}/{loyalty.rewardThreshold || 9} stamps
          {loyalty.rewardsAvailable ? (
            <Tag color="gold" style={{ marginLeft: 8 }}>
              {loyalty.rewardsAvailable} reward(s)
            </Tag>
          ) : null}
        </div>
      ) : null}

      {sentToKitchen ? (
        <div style={{ padding: '8px 16px', background: '#e6f4ff', borderBottom: '1px solid #91caff', fontSize: 12, color: '#0958d9' }}>
          🔥 Sent to kitchen — settle when ready or click Recall KOT to modify items.
        </div>
      ) : null}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: compact ? 8 : 12, display: 'flex', flexDirection: 'column' }}>
        {cart.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Cart is empty. Tap a product to add."
            />
          </div>
        ) : (
          <List
            dataSource={cart}
            itemLayout="horizontal"
            renderItem={(item) => (
              <List.Item
                key={item.key}
                style={{ padding: '10px 4px', alignItems: 'center' }}
                actions={[
                  <Button
                    key="edit"
                    type="text"
                    size="small"
                    icon={<EditOutlined />}
                    disabled={sentToKitchen}
                    onClick={() => onEdit(item)}
                  />,
                  <Button
                    key="remove"
                    type="text"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    disabled={sentToKitchen}
                    onClick={() => onRemove(item)}
                  />,
                ]}
              >
                <div
                  style={{
                    width: 56,
                    height: 56,
                    flexShrink: 0,
                    borderRadius: 10,
                    overflow: 'hidden',
                    background: 'linear-gradient(135deg, #f8f9ff 0%, #eef2ff 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 26,
                    marginRight: 10,
                  }}
                >
                  {item.product.image ? (
                    <img
                      src={item.product.image}
                      alt={item.product.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    itemThumbnailFallback(item.product.name, posType)
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Text strong style={{ fontSize: 13 }} ellipsis>
                    {item.product.name}
                  </Text>
                  {item.modifiers.length > 0 && (
                    <div style={{ fontSize: 11, color: '#8c8c8c', marginTop: 2 }}>{modifierSummary(item)}</div>
                  )}
                  {item.note ? <div style={{ fontSize: 11, color: '#fa8c16', marginTop: 2 }}>📝 {item.note}</div> : null}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 8 }}>
                  <Button
                    size="small"
                    style={{ width: 34, height: 34 }}
                    icon={<MinusOutlined />}
                    disabled={sentToKitchen}
                    onClick={() => onDec(item)}
                  />
                  <span style={{ minWidth: 20, textAlign: 'center', fontWeight: 700, fontSize: 13 }}>{item.quantity}</span>
                  <Button
                    size="small"
                    style={{ width: 34, height: 34 }}
                    icon={<PlusOutlined />}
                    disabled={sentToKitchen}
                    onClick={() => onInc(item)}
                  />
                  <div style={{ marginLeft: 8, fontSize: 12, color: '#595959' }}>
                    {formatMoney(item.unitPrice * item.quantity, currency)}
                  </div>
                </div>
              </List.Item>
            )}
          />
        )}
      </div>

      <div style={{ padding: compact ? 12 : '12px 16px', borderTop: '1px solid #f0f0f0', background: '#fafafa', flexShrink: 0 }}>
        <SummaryRow label="Subtotal" value={formatMoney(totals.subTotal, currency)} />
        {totals.serviceCharge > 0 && (
          <SummaryRow label="Service charge" value={formatMoney(totals.serviceCharge, currency)} />
        )}
        {totals.tax > 0 && <SummaryRow label="Tax" value={formatMoney(totals.tax, currency)} />}
        {totals.discount > 0 && (
          <SummaryRow label="Discount" value={`-${formatMoney(totals.discount, currency)}`} green />
        )}
        {totals.tip > 0 && <SummaryRow label="Tip" value={formatMoney(totals.tip, currency)} />}
        <Divider style={{ margin: '10px 0' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text strong style={{ fontSize: 17 }}>
            Total
          </Text>
          <Text strong style={{ fontSize: 22, color: '#165DFF' }}>
            {formatMoney(totals.total, currency)}
          </Text>
        </div>

        <Space direction="vertical" style={{ width: '100%', marginTop: 10, gap: 8 }}>
          <Button
            type="primary"
            size="large"
            block
            icon={<ShoppingCartOutlined />}
            disabled={cart.length === 0}
            loading={processing}
            onClick={onCheckout}
          >
            Charge {formatMoney(totals.total, currency)}
          </Button>
          {sentToKitchen && onUnsend && (
            <Button
              block
              icon={<ReloadOutlined />}
              disabled={cart.length === 0}
              onClick={onUnsend}
            >
              Recall from Production (keep editing)
            </Button>
          )}
          {onHold && (
            <Button
              block
              icon={<PauseCircleOutlined />}
              disabled={cart.length === 0 || sentToKitchen}
              onClick={onHold}
            >
              Hold / park order
            </Button>
          )}
        </Space>
      </div>
    </div>
  );
};

const SummaryRow: React.FC<{ label: string; value: string; green?: boolean }> = ({ label, value, green }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
    <Text type="secondary">{label}</Text>
    <span style={{ color: green ? '#52c41a' : undefined }}>{value}</span>
  </div>
);

export default CartPanel;
