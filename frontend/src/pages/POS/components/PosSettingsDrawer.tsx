import React, { useEffect, useState } from 'react';
import { Button, Divider, Drawer, Form, Input, InputNumber, Select, Space, Switch, Typography, message } from 'antd';
import type { PosCrmDefaults, PosEntity } from '../types';
import { posApi } from '../posApi';

const { Text } = Typography;

interface PosSettingsDrawerProps {
  open: boolean;
  pos: PosEntity;
  crmDefaults?: PosCrmDefaults | null;
  onClose: () => void;
  onSaved: (updated: PosEntity) => void;
}

const POS_TYPE_OPTIONS = [
  { value: 'retail', label: 'Retail Counter' },
  { value: 'coffee_shop', label: 'Cafe / Beverage' },
  { value: 'pizza', label: 'Pizza / QSR' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'custom', label: 'Custom Store' },
];

const CURRENCY_OPTIONS = [
  { value: 'INR', label: 'INR (₹)' },
  { value: 'USD', label: 'USD ($)' },
  { value: 'GBP', label: 'GBP (£)' },
  { value: 'EUR', label: 'EUR (€)' },
  { value: 'AED', label: 'AED' },
  { value: 'SGD', label: 'SGD' },
];

const PosSettingsDrawer: React.FC<PosSettingsDrawerProps> = ({
  open,
  pos,
  crmDefaults,
  onClose,
  onSaved,
}) => {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const useCrmTax = Form.useWatch('useCrmDefaultTax', form);

  useEffect(() => {
    if (!open || !pos) return;
    form.setFieldsValue({
      name: pos.name || 'POS',
      type: pos.type || 'retail',
      currency: pos.config?.currency || crmDefaults?.currency || 'INR',
      useCrmDefaultTax: pos.config?.useCrmDefaultTax !== false,
      taxRate: Number(pos.config?.taxRate) || 0,
      useProductTax: pos.config?.useProductTax !== false,
      serviceChargeRate: Number(pos.config?.serviceChargeRate) || 0,
      enableTips: pos.config?.enableTips !== false,
      tipPercentagesText: (pos.config?.tipPercentages || [10, 15, 20]).join(', '),
      requireCustomer: Boolean(pos.config?.requireCustomer),
      printReceipt: pos.config?.printReceipt !== false,
      loyaltyRewardAmount: Number(pos.config?.loyaltyRewardAmount) || 0,
      receiptFooter: pos.config?.receiptFooter || '',
    });
  }, [open, pos, crmDefaults, form]);

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const parsedTips = String(values.tipPercentagesText || '')
        .split(',')
        .map((token) => Number(token.trim()))
        .filter((num) => Number.isFinite(num) && num > 0 && num <= 100);

      const updated = await posApi.updatePos(pos._id, {
        name: values.name.trim(),
        type: values.type,
        config: {
          currency: values.currency || 'INR',
          useCrmDefaultTax: Boolean(values.useCrmDefaultTax),
          taxRate: Number(values.taxRate) || 0,
          useProductTax: Boolean(values.useProductTax),
          serviceChargeRate: Number(values.serviceChargeRate) || 0,
          enableTips: Boolean(values.enableTips),
          tipPercentages: parsedTips.length > 0 ? parsedTips : [10, 15, 20],
          requireCustomer: Boolean(values.requireCustomer),
          printReceipt: Boolean(values.printReceipt),
          loyaltyRewardAmount: Number(values.loyaltyRewardAmount) || 0,
          receiptFooter: values.receiptFooter || '',
        },
      });
      message.success('POS settings saved');
      onSaved(updated);
      onClose();
    } catch (error: unknown) {
      const err = error as { message?: string; errorFields?: unknown };
      if (!err?.errorFields) {
        message.error(err?.message || 'Failed to save POS settings');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      title="POS Register Settings"
      placement="right"
      open={open}
      onClose={onClose}
      width={440}
      styles={{ wrapper: { maxWidth: '100vw' } }}
      extra={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" loading={saving} onClick={handleSave}>
            Save settings
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical">
        <Form.Item label="Register Name" name="name" rules={[{ required: true, message: 'Enter register name' }]}>
          <Input placeholder="Main Counter POS" />
        </Form.Item>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Form.Item label="Business Mode" name="type" style={{ flex: '1 1 180px', minWidth: 160 }}>
            <Select options={POS_TYPE_OPTIONS} />
          </Form.Item>
          <Form.Item label="Currency" name="currency" style={{ flex: '0 1 140px', minWidth: 120 }}>
            <Select options={CURRENCY_OPTIONS} />
          </Form.Item>
        </div>

        <Divider style={{ marginTop: 8 }}>GST / Tax & Charges</Divider>

        <Form.Item
          label={`Use CRM Default Tax (${crmDefaults?.taxName || 'GST'} ${crmDefaults?.taxRate ?? 0}%)`}
          name="useCrmDefaultTax"
          valuePropName="checked"
          extra="Uses default tax from CRM Tax Settings whenever POS custom rate is 0%."
        >
          <Switch />
        </Form.Item>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Form.Item
            label="POS Custom Tax (%)"
            name="taxRate"
            style={{ flex: '1 1 160px' }}
            tooltip={useCrmTax ? 'Set > 0% to override CRM default tax, or turn off CRM default toggle for 0%.' : undefined}
          >
            <InputNumber min={0} max={100} precision={2} style={{ width: '100%' }} addonAfter="%" />
          </Form.Item>

          <Form.Item label="Service Charge (%)" name="serviceChargeRate" style={{ flex: '1 1 160px' }}>
            <InputNumber min={0} max={100} precision={2} style={{ width: '100%' }} addonAfter="%" />
          </Form.Item>
        </div>

        <Form.Item
          label="Apply Product-Level Tax Rates"
          name="useProductTax"
          valuePropName="checked"
          extra="Respect GST % configured on individual products when greater than 0."
        >
          <Switch />
        </Form.Item>

        <Divider>Checkout, Loyalty & Receipt</Divider>

        <Space wrap size="large" style={{ width: '100%', justifyContent: 'space-between', marginBottom: 12 }}>
          <Form.Item label="Enable Tips" name="enableTips" valuePropName="checked" style={{ marginBottom: 0 }}>
            <Switch />
          </Form.Item>
          <Form.Item label="Require Customer" name="requireCustomer" valuePropName="checked" style={{ marginBottom: 0 }}>
            <Switch />
          </Form.Item>
          <Form.Item label="Print Receipts" name="printReceipt" valuePropName="checked" style={{ marginBottom: 0 }}>
            <Switch />
          </Form.Item>
        </Space>

        <Form.Item label="Quick Tip Percentages" name="tipPercentagesText" extra="Comma-separated percentages (e.g. 5, 10, 15)">
          <Input placeholder="10, 15, 20" />
        </Form.Item>

        <Form.Item
          label="Loyalty Reward Discount Value"
          name="loyaltyRewardAmount"
          extra="0 = free lowest-priced item on bill; enter amount for fixed reward discount."
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>

        <Form.Item label="Receipt Footer / GSTIN Note" name="receiptFooter">
          <Input.TextArea rows={3} placeholder="Thank you for your business! GSTIN: ..." />
        </Form.Item>

        <Text type="secondary" style={{ fontSize: 12 }}>
          Changes take effect immediately on the register and receipts.
        </Text>
      </Form>
    </Drawer>
  );
};

export default PosSettingsDrawer;
