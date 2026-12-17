import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Divider,
  Drawer,
  Input,
  InputNumber,
  Row,
  Segmented,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  BankOutlined,
  CreditCardOutlined,
  MobileOutlined,
  PlusOutlined,
  SearchOutlined,
  SplitCellsOutlined,
  StarOutlined,
  UserAddOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { CartItem, MediaKind, PosClientSummary, PosLoyalty, PosTable, SalePaymentLine } from '../types';
import { posApi } from '../posApi';
import type { CartTotals } from '../utils';
import { formatMoney, modifierSummary } from '../utils';
import AutoCompleteAsync from '@/components/AutoCompleteAsync';

const { Text, Title } = Typography;

interface CheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  media: MediaKind;
  currency: string;
  cart: CartItem[];
  totals: CartTotals;
  orderType: 'dine_in' | 'takeaway' | 'delivery';
  onChangeOrderType: (type: 'dine_in' | 'takeaway' | 'delivery') => void;
  tables: PosTable[];
  tableId?: string;
  onChangeTable: (tableId?: string) => void;
  enableTips?: boolean;
  requireCustomer?: boolean;
  tip: number;
  onChangeTip: (tip: number) => void;
  tipPercentages?: number[];
  discount: number;
  onChangeDiscount: (discount: number) => void;
  customerName: string;
  onChangeCustomerName: (value: string) => void;
  customerPhone: string;
  onChangeCustomerPhone: (value: string) => void;
  customerId?: string;
  customerType?: 'retail' | 'wholesale';
  onSelectClient?: (clientId?: string) => void;
  onQuickClientCreated?: (client: PosClientSummary) => void;
  notes: string;
  onChangeNotes: (value: string) => void;
  loyalty: PosLoyalty | null;
  redeemReward?: boolean;
  rewardDiscountPreview?: number;
  onToggleRedeemReward?: (checked: boolean) => void;
  onLookupLoyalty: (query: string) => void;
  onClearLoyalty: () => void;
  onConfirm: (payment: {
    method: string;
    payments: SalePaymentLine[];
    cashTendered: number;
    redeemReward?: boolean;
  }) => void;
  processing?: boolean;
}

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash', icon: <WalletOutlined /> },
  { value: 'card', label: 'Card', icon: <CreditCardOutlined /> },
  { value: 'mobile', label: 'UPI / Mobile', icon: <MobileOutlined /> },
  { value: 'other', label: 'Other', icon: <BankOutlined /> },
];

const CheckoutDrawer: React.FC<CheckoutDrawerProps> = ({
  open,
  onClose,
  media,
  currency,
  cart,
  totals,
  orderType,
  onChangeOrderType,
  tables,
  tableId,
  onChangeTable,
  enableTips = true,
  requireCustomer = false,
  tip,
  onChangeTip,
  tipPercentages = [10, 15, 20],
  discount,
  onChangeDiscount,
  customerName,
  onChangeCustomerName,
  customerPhone,
  onChangeCustomerPhone,
  customerId,
  customerType,
  onSelectClient,
  onQuickClientCreated,
  notes,
  onChangeNotes,
  loyalty,
  redeemReward = false,
  rewardDiscountPreview = 0,
  onToggleRedeemReward,
  onLookupLoyalty,
  onClearLoyalty,
  onConfirm,
  processing,
}) => {
  const [method, setMethod] = useState('cash');
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [paymentRef, setPaymentRef] = useState('');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitLines, setSplitLines] = useState<SalePaymentLine[]>([
    { method: 'cash', amount: 0, ref: '' },
    { method: 'card', amount: 0, ref: '' },
  ]);
  const [lookup, setLookup] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickType, setQuickType] = useState<'retail' | 'wholesale'>('retail');
  const [creatingClient, setCreatingClient] = useState(false);

  useEffect(() => {
    if (open) {
      setCashTendered(totals.total);
      setMethod('cash');
      setPaymentRef('');
      setSplitEnabled(false);
      setSplitLines([
        { method: 'cash', amount: 0, ref: '' },
        { method: 'card', amount: 0, ref: '' },
      ]);
      setQuickAddOpen(false);
    }
  }, [open]);

  // Keep default exact cash synced when total updates due to tip/discount changes before cashier edits tendered cash.
  useEffect(() => {
    if (open && method === 'cash' && !splitEnabled) {
      setCashTendered((prev) => (prev === 0 || prev < totals.total ? totals.total : prev));
    }
  }, [open, method, splitEnabled, totals.total]);

  const change = useMemo(() => {
    if (splitEnabled) {
      const splitCashPaid = splitLines
        .filter((line) => line.method === 'cash')
        .reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
      if (splitCashPaid <= 0) return 0;
      return Math.max(0, Math.round((cashTendered - splitCashPaid + Number.EPSILON) * 100) / 100);
    }
    if (method !== 'cash') return 0;
    return Math.max(0, Math.round((cashTendered - totals.total + Number.EPSILON) * 100) / 100);
  }, [cashTendered, totals.total, method, splitEnabled, splitLines]);

  const splitTotal = splitLines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  const splitRemaining = Math.round((totals.total - splitTotal + Number.EPSILON) * 100) / 100;
  const splitCashPaid = splitLines
    .filter((line) => line.method === 'cash')
    .reduce((sum, line) => sum + (Number(line.amount) || 0), 0);

  const quickTenders = useMemo(() => {
    const total = totals.total;
    const steps = currency.toUpperCase() === 'INR' ? [10, 50, 100, 500] : [5, 10, 20, 50];
    const candidates = [total, ...steps.map((step) => Math.ceil(total / step) * step)];
    return Array.from(new Set(candidates.map((v) => Math.round(v * 100) / 100)));
  }, [totals.total, currency]);

  const hasCustomerInfo =
    Boolean(customerId) ||
    Boolean(customerPhone.trim()) ||
    Boolean(customerName.trim() && customerName.trim().toLowerCase() !== 'guest');

  const canConfirm = useMemo(() => {
    if (cart.length === 0) return false;
    if (requireCustomer && !hasCustomerInfo) return false;
    if (splitEnabled) {
      if (totals.total > 0 && splitTotal <= 0) return false;
      if (splitCashPaid > 0 && cashTendered > 0 && cashTendered < splitCashPaid - 0.001) return false;
      return true;
    }
    if (method === 'cash') return cashTendered >= totals.total - 0.001;
    return true;
  }, [cart.length, requireCustomer, hasCustomerInfo, splitEnabled, splitTotal, splitCashPaid, method, cashTendered, totals.total]);

  const handleConfirm = () => {
    if (requireCustomer && !hasCustomerInfo) {
      message.warning('Customer details are required for checkout.');
      return;
    }
    if (!canConfirm) {
      message.warning('Payment amount is not enough to settle the order.');
      return;
    }
    const payments: SalePaymentLine[] = splitEnabled
      ? splitLines.filter((line) => Number(line.amount) > 0).map((line) => ({ ...line, amount: Number(line.amount) }))
      : [{ method: method as SalePaymentLine['method'], amount: totals.total, ref: method === 'cash' ? '' : paymentRef.trim() }];
    const effectiveCashTendered = splitEnabled
      ? splitCashPaid > 0
        ? Math.max(splitCashPaid, Number(cashTendered) || 0)
        : 0
      : method === 'cash'
        ? Number(cashTendered) || 0
        : 0;
    onConfirm({
      method,
      payments,
      cashTendered: effectiveCashTendered,
      redeemReward: Boolean(redeemReward && loyalty && (loyalty.rewardsAvailable || 0) > 0),
    });
  };

  const handleQuickCreateClient = async () => {
    if (!quickName.trim()) {
      message.warning('Enter customer name');
      return;
    }
    setCreatingClient(true);
    try {
      const created = await posApi.createQuickClient({
        name: quickName.trim(),
        phone: quickPhone.trim() || undefined,
        customerType: quickType,
      });
      onQuickClientCreated?.(created);
      setQuickName('');
      setQuickPhone('');
      setQuickAddOpen(false);
      message.success(`${quickType === 'wholesale' ? 'Wholesale' : 'Retail'} customer added`);
    } catch (error: unknown) {
      const err = error as { message?: string };
      message.error(err?.message || 'Failed to add customer');
    } finally {
      setCreatingClient(false);
    }
  };

  const updateSplit = (index: number, patch: Partial<SalePaymentLine>) => {
    setSplitLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };

  const content = (
    <Row gutter={24}>
      <Col xs={24} lg={11}>
        <Title level={5}>Order details</Title>
        <Segmented
          block
          value={orderType}
          onChange={(value) => onChangeOrderType(value as 'dine_in' | 'takeaway' | 'delivery')}
          options={[
            { label: 'Dine-in', value: 'dine_in' },
            { label: 'Takeaway', value: 'takeaway' },
            { label: 'Delivery', value: 'delivery' },
          ]}
        />
        {orderType === 'dine_in' && (
          <Select
            style={{ width: '100%', marginTop: 10 }}
            placeholder="Select table"
            value={tableId}
            onChange={onChangeTable}
            allowClear
            options={tables.map((table) => ({
              value: table._id,
              label: `${table.name}${table.seats ? ` · ${table.seats} seats` : ''} (${table.status})`,
            }))}
          />
        )}

        <Divider style={{ margin: '16px 0' }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Space size={6}>
            <Title level={5} style={{ margin: 0 }}>
              Customer {requireCustomer ? <Text type="danger">*</Text> : null}
            </Title>
            {customerType && (
              <Tag color={customerType === 'wholesale' ? 'purple' : 'blue'}>
                {customerType === 'wholesale' ? 'Wholesale' : 'Retail'}
              </Tag>
            )}
          </Space>
          <Button
            size="small"
            icon={<UserAddOutlined />}
            onClick={() => setQuickAddOpen((prev) => !prev)}
          >
            {quickAddOpen ? 'Close' : 'Quick Add'}
          </Button>
        </div>
        {quickAddOpen && (
          <div style={{ marginBottom: 10, padding: 10, background: '#f6ffed', border: '1px solid #b7eb8f', borderRadius: 8 }}>
            <Space direction="vertical" style={{ width: '100%' }} size={6}>
              <Input
                size="small"
                placeholder="New customer name *"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', width: '100%' }}>
                <Input
                  size="small"
                  style={{ flex: '1 1 130px' }}
                  placeholder="Phone number"
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                />
                <Select
                  size="small"
                  value={quickType}
                  style={{ flex: '1 1 130px', minWidth: 120 }}
                  onChange={(val) => setQuickType(val)}
                  options={[
                    { value: 'retail', label: 'Retail Customer' },
                    { value: 'wholesale', label: 'Wholesale Customer' },
                  ]}
                />
              </div>
              <Button
                size="small"
                type="primary"
                icon={<PlusOutlined />}
                loading={creatingClient}
                onClick={handleQuickCreateClient}
                block
              >
                Save & Attach Customer
              </Button>
            </Space>
          </div>
        )}
        <div style={{ marginBottom: 8 }}>
          <AutoCompleteAsync
            entity="client"
            displayLabels={['name', 'phone']}
            searchFields="name,phone,email"
            placeholder="Search saved customer (name, phone, email)"
            value={customerId}
            onChange={(value: any) => onSelectClient?.(value)}
          />
        </div>
        <Space.Compact style={{ width: '100%' }}>
          <Input
            placeholder="Phone or name"
            value={lookup}
            onChange={(event) => setLookup(event.target.value)}
            onPressEnter={() => lookup && onLookupLoyalty(lookup)}
            prefix={<SearchOutlined />}
          />
          <Button type="primary" onClick={() => lookup && onLookupLoyalty(lookup)}>
            Find
          </Button>
        </Space.Compact>
        {loyalty ? (
          <div style={{ marginTop: 10, padding: 10, background: '#fff7e6', borderRadius: 8 }}>
            <Space style={{ justifyContent: 'space-between', width: '100%' }}>
              <Text strong>
                <StarOutlined /> {loyalty.name || 'Customer'}
              </Text>
              <Button size="large" type="link" onClick={onClearLoyalty}>
                Clear
              </Button>
            </Space>
            <div style={{ fontSize: 12 }}>
              {loyalty.phone} · {loyalty.stamps || 0}/{loyalty.rewardThreshold || 9} stamps
              {loyalty.rewardsAvailable ? <Tag color="gold" style={{ marginLeft: 6 }}>{loyalty.rewardsAvailable} reward</Tag> : null}
            </div>
            {(loyalty.rewardsAvailable || 0) > 0 && (
              <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 12 }}>
                  Redeem 1 reward {rewardDiscountPreview > 0 ? `(-${formatMoney(rewardDiscountPreview, currency)})` : ''}
                </Text>
                <Switch
                  size="small"
                  checked={redeemReward}
                  onChange={(checked) => onToggleRedeemReward?.(checked)}
                />
              </div>
            )}
            {loyalty.favoriteItems && loyalty.favoriteItems.length > 0 && (
              <div style={{ fontSize: 11, color: '#8c8c8c', marginTop: 4 }}>
                Favourites: {loyalty.favoriteItems.slice(0, 4).join(', ')}
              </div>
            )}
          </div>
        ) : null}
        <Input
          style={{ marginTop: 10 }}
          placeholder="Customer name"
          value={customerName}
          onChange={(event) => onChangeCustomerName(event.target.value)}
        />
        <Input
          style={{ marginTop: 8 }}
          placeholder="Customer phone"
          value={customerPhone}
          onChange={(event) => onChangeCustomerPhone(event.target.value)}
        />

        <Divider style={{ margin: '16px 0' }} />
        <Input.TextArea rows={2} placeholder="Order notes" value={notes} onChange={(event) => onChangeNotes(event.target.value)} />

        <Divider style={{ margin: '16px 0' }} />
        <Text strong>Items ({cart.length})</Text>
        <div style={{ maxHeight: 220, overflow: 'auto', marginTop: 8 }}>
          {cart.map((item) => (
            <div key={item.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px dashed #f0f0f0' }}>
              <div style={{ minWidth: 0 }}>
                <Text style={{ fontSize: 13 }}>
                  {item.quantity} × {item.product.name}
                </Text>
                {item.modifiers.length > 0 && <div style={{ fontSize: 11, color: '#8c8c8c' }}>{modifierSummary(item)}</div>}
              </div>
              <Text strong style={{ fontSize: 13 }}>
                {formatMoney(item.unitPrice * item.quantity, currency)}
              </Text>
            </div>
          ))}
        </div>
      </Col>

      <Col xs={24} lg={13}>
        <div style={{ background: '#f7f9ff', borderRadius: 12, padding: 16 }}>
          <Line label="Subtotal" value={formatMoney(totals.subTotal, currency)} />
          {totals.serviceCharge > 0 && <Line label="Service charge" value={formatMoney(totals.serviceCharge, currency)} />}
          {totals.tax > 0 && <Line label="Tax" value={formatMoney(totals.tax, currency)} />}
          {totals.discount > 0 && <Line label="Discount" value={`-${formatMoney(totals.discount, currency)}`} />}
          {enableTips && totals.tip > 0 && <Line label="Tip" value={formatMoney(totals.tip, currency)} />}
          <Divider style={{ margin: '8px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Text strong style={{ fontSize: 16 }}>
              Amount due
            </Text>
            <Text strong style={{ fontSize: 24, color: '#165DFF' }}>
              {formatMoney(totals.total, currency)}
            </Text>
          </div>
        </div>

        {enableTips && (
          <div style={{ marginTop: 16 }}>
            <Text strong>Tip</Text>
            <Space wrap style={{ marginTop: 6 }}>
              <Button size="large" onClick={() => onChangeTip(0)} type={tip === 0 ? 'primary' : 'default'}>
                No tip
              </Button>
              {tipPercentages.map((percent) => {
                const amount = Math.round(((totals.subTotal * percent) / 100) * 100) / 100;
                return (
                  <Button key={percent} size="large" onClick={() => onChangeTip(amount)} type={Math.abs(tip - amount) < 0.01 ? 'primary' : 'default'}>
                    {percent}% · {formatMoney(amount, currency)}
                  </Button>
                );
              })}
              <InputNumber
                min={0}
                size="large"
                value={tip}
                onChange={(value) => onChangeTip(Number(value) || 0)}
                addonAfter={currency}
                style={{ width: 150 }}
              />
            </Space>
          </div>
        )}

        <div style={{ marginTop: 12 }}>
          <Text strong>Manual Discount</Text>
          <InputNumber
            min={0}
            max={totals.subTotal}
            value={discount}
            onChange={(value) => onChangeDiscount(Number(value) || 0)}
            addonAfter={currency}
            style={{ width: '100%', marginTop: 6 }}
          />
        </div>

        <Divider style={{ margin: '16px 0' }} />
        <Space style={{ justifyContent: 'space-between', width: '100%' }}>
          <Text strong>Payment</Text>
          <Button
            size="large"
            icon={<SplitCellsOutlined />}
            type={splitEnabled ? 'primary' : 'default'}
            onClick={() => {
              setSplitEnabled((prev) => {
                const next = !prev;
                if (next && splitLines.every((l) => !l.amount)) {
                  const half = Math.round((totals.total / 2) * 100) / 100;
                  setSplitLines([
                    { method: 'cash', amount: half, ref: '' },
                    { method: 'mobile', amount: Math.max(0, Math.round((totals.total - half) * 100) / 100), ref: '' },
                  ]);
                  setCashTendered(half);
                }
                return next;
              });
            }}
          >
            Split
          </Button>
        </Space>

        {!splitEnabled ? (
          <>
            <Row gutter={[8, 8]} style={{ marginTop: 8 }}>
              {PAYMENT_METHODS.map((entry) => (
                <Col span={12} key={entry.value}>
                  <Button
                    block
                    size="large"
                    icon={entry.icon}
                    type={method === entry.value ? 'primary' : 'default'}
                    onClick={() => {
                      setMethod(entry.value);
                      if (entry.value === 'cash' && cashTendered < totals.total) {
                        setCashTendered(totals.total);
                      }
                    }}
                  >
                    {entry.label}
                  </Button>
                </Col>
              ))}
            </Row>

            {method === 'cash' ? (
              <div style={{ marginTop: 12 }}>
                <Text strong>Cash received</Text>
                <InputNumber
                  min={0}
                  value={cashTendered}
                  onChange={(value) => setCashTendered(Number(value) || 0)}
                  style={{ width: '100%', marginTop: 6 }}
                  addonAfter={currency}
                />
                <Space wrap style={{ marginTop: 8 }}>
                  {quickTenders.map((amount) => (
                    <Button key={amount} size="large" onClick={() => setCashTendered(amount)}>
                      {formatMoney(amount, currency)}
                    </Button>
                  ))}
                  <Button size="large" onClick={() => setCashTendered(totals.total)}>
                    Exact
                  </Button>
                </Space>
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between' }}>
                  <Text>Change</Text>
                  <Text strong style={{ color: '#52c41a' }}>
                    {formatMoney(change, currency)}
                  </Text>
                </div>
              </div>
            ) : (
              <div style={{ marginTop: 12 }}>
                <Text strong>Transaction / Reference ID (optional)</Text>
                <Input
                  style={{ marginTop: 6 }}
                  placeholder={method === 'mobile' ? 'UPI / UTR Reference' : 'Card Auth / Ref No.'}
                  value={paymentRef}
                  onChange={(event) => setPaymentRef(event.target.value)}
                />
              </div>
            )}
          </>
        ) : (
          <div style={{ marginTop: 8 }}>
            {splitLines.map((line, index) => (
              <div key={index} style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                <Select
                  value={line.method}
                  style={{ flex: '0 0 130px', minWidth: 120 }}
                  onChange={(value) => updateSplit(index, { method: value as SalePaymentLine['method'] })}
                  options={PAYMENT_METHODS.map((entry) => ({ value: entry.value, label: entry.label }))}
                />
                <InputNumber
                  min={0}
                  style={{ flex: '1 1 120px', minWidth: 110 }}
                  value={line.amount}
                  onChange={(value) => updateSplit(index, { amount: Number(value) || 0 })}
                  addonAfter={currency}
                />
                <Input
                  style={{ flex: '1 1 100px', minWidth: 96 }}
                  placeholder="Ref #"
                  value={line.ref || ''}
                  onChange={(event) => updateSplit(index, { ref: event.target.value })}
                />
              </div>
            ))}
            {splitCashPaid > 0 && (
              <div style={{ marginBottom: 8 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Cash handed ({formatMoney(splitCashPaid, currency)} due in cash)
                </Text>
                <InputNumber
                  min={0}
                  style={{ width: '100%', marginTop: 4 }}
                  value={cashTendered}
                  onChange={(value) => setCashTendered(Number(value) || 0)}
                  addonAfter={currency}
                />
                {change > 0 && (
                  <div style={{ marginTop: 4, display: 'flex', justifyContent: 'space-between' }}>
                    <Text>Change due</Text>
                    <Text strong style={{ color: '#52c41a' }}>
                      {formatMoney(change, currency)}
                    </Text>
                  </div>
                )}
              </div>
            )}
            <Space>
              <Button size="large" onClick={() => setSplitLines((prev) => [...prev, { method: 'cash', amount: 0, ref: '' }])}>
                + Add payer
              </Button>
              <Button size="large" onClick={() => setSplitLines((prev) => prev.slice(0, Math.max(1, prev.length - 1)))}>
                − Remove
              </Button>
            </Space>
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between' }}>
              <Text>Remaining</Text>
              <Text strong style={{ color: splitRemaining > 0 ? '#fa8c16' : '#52c41a' }}>
                {formatMoney(splitRemaining, currency)}
              </Text>
            </div>
          </div>
        )}

        {splitEnabled && splitTotal < totals.total - 0.001 && (
          <Alert style={{ marginTop: 10 }} type="warning" showIcon message="Partial payment — the order will be saved as partially paid." />
        )}

        <Button
          type="primary"
          size="large"
          block
          style={{ marginTop: 16, height: 52, fontSize: 18 }}
          loading={processing}
          disabled={!canConfirm}
          onClick={handleConfirm}
        >
          Confirm {formatMoney(splitEnabled ? splitTotal || totals.total : totals.total, currency)}
        </Button>
      </Col>
    </Row>
  );

  return (
    <Drawer
      title="Checkout & settlement"
      placement="right"
      open={open}
      onClose={onClose}
      width={media === 'desktop' ? 980 : '100%'}
      destroyOnHidden={false}
      styles={{ body: { paddingBottom: 24 } }}
    >
      {content}
    </Drawer>
  );
};

const Line: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
    <Text type="secondary">{label}</Text>
    <span>{value}</span>
  </div>
);

export default CheckoutDrawer;
