import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Divider,
  Form,
  Input,
  Modal,
  Space,
  Switch,
  Table,
  Typography,
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  PlusOutlined,
  RedoOutlined,
} from '@ant-design/icons';

import PageHeader from '@/components/PageHeader';
import TaxForm from '@/forms/TaxForm';
import useLanguage from '@/locale/useLanguage';
import { request } from '@/request';

const { Title, Text } = Typography;

interface TaxRecord {
  _id: string;
  taxName: string;
  taxValue: number;
  isDefault?: boolean;
  enabled?: boolean;
}

export default function TaxSettings() {
  const translate = useLanguage();
  const [form] = Form.useForm();
  const [taxes, setTaxes] = useState<TaxRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<TaxRecord | null>(null);
  const [searchText, setSearchText] = useState('');

  const fetchTaxes = useCallback(async (query = '') => {
    setLoading(true);
    try {
      const options: Record<string, unknown> = { page: 1, items: 50 };
      if (query.trim()) {
        options.q = query.trim();
        options.fields = 'taxName';
      }
      const res = await request.list({ entity: 'taxes', options });
      if (res?.success && Array.isArray(res.result)) {
        setTaxes(res.result as TaxRecord[]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTaxes();
  }, [fetchTaxes]);

  const openCreate = () => {
    setEditingTax(null);
    form.resetFields();
    form.setFieldsValue({ enabled: true, isDefault: false });
    setModalOpen(true);
  };

  const openEdit = (record: TaxRecord) => {
    setEditingTax(record);
    form.setFieldsValue({
      taxName: record.taxName,
      taxValue: record.taxValue,
      enabled: record.enabled !== false,
      isDefault: Boolean(record.isDefault),
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const jsonData = {
        taxName: values.taxName,
        taxValue: values.taxValue,
        enabled: values.enabled !== false,
        isDefault: Boolean(values.isDefault),
      };

      const res = editingTax
        ? await request.update({ entity: 'taxes', id: editingTax._id, jsonData })
        : await request.create({ entity: 'taxes', jsonData });

      if (res?.success) {
        setModalOpen(false);
        form.resetFields();
        setEditingTax(null);
        await fetchTaxes(searchText);
      }
    } catch {
      // validation or request error already handled by form / request handler
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (
    record: TaxRecord,
    patch: Partial<Pick<TaxRecord, 'enabled' | 'isDefault'>>
  ) => {
    setUpdatingId(record._id);
    try {
      const res = await request.update({
        entity: 'taxes',
        id: record._id,
        jsonData: {
          taxName: record.taxName,
          taxValue: record.taxValue,
          enabled: patch.enabled !== undefined ? patch.enabled : record.enabled !== false,
          isDefault: patch.isDefault !== undefined ? patch.isDefault : Boolean(record.isDefault),
        },
      });
      if (res?.success) {
        await fetchTaxes(searchText);
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const columns = [
    {
      title: translate('Name'),
      dataIndex: 'taxName',
      key: 'taxName',
    },
    {
      title: translate('Value'),
      dataIndex: 'taxValue',
      key: 'taxValue',
      align: 'right' as const,
      width: 110,
      render: (value: number) => `${value}%`,
    },
    {
      title: translate('Default'),
      dataIndex: 'isDefault',
      key: 'isDefault',
      align: 'center' as const,
      width: 100,
      render: (checked: boolean, record: TaxRecord) => (
        <Switch
          checked={Boolean(checked)}
          loading={updatingId === record._id}
          checkedChildren={<CheckOutlined />}
          unCheckedChildren={<CloseOutlined />}
          onChange={(nextChecked) => handleToggle(record, { isDefault: nextChecked })}
        />
      ),
    },
    {
      title: translate('enabled'),
      dataIndex: 'enabled',
      key: 'enabled',
      align: 'center' as const,
      width: 100,
      render: (checked: boolean, record: TaxRecord) => (
        <Switch
          checked={checked !== false}
          loading={updatingId === record._id}
          checkedChildren={<CheckOutlined />}
          unCheckedChildren={<CloseOutlined />}
          onChange={(nextChecked) => handleToggle(record, { enabled: nextChecked })}
        />
      ),
    },
    {
      title: '',
      key: 'actions',
      align: 'right' as const,
      width: 90,
      render: (_: unknown, record: TaxRecord) => (
        <Button
          type="text"
          icon={<EditOutlined />}
          onClick={() => openEdit(record)}
        >
          {translate('Edit')}
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={translate('Tax Settings')}
        ghost={false}
        extra={[
          <Input
            key="search"
            placeholder={translate('search')}
            value={searchText}
            allowClear
            style={{ width: '100%', maxWidth: 220 }}
            onChange={(e) => {
              const next = e.target.value;
              setSearchText(next);
              fetchTaxes(next);
            }}
          />,
          <Button
            key="refresh"
            icon={<RedoOutlined />}
            onClick={() => fetchTaxes(searchText)}
          >
            {translate('Refresh')}
          </Button>,
          <Button
            key="add"
            type="primary"
            icon={<PlusOutlined />}
            onClick={openCreate}
          >
            {translate('add_new_tax')}
          </Button>,
        ]}
        style={{
          padding: '20px 0px',
        }}
      />

      <Divider />

      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <div>
          <Title level={4} style={{ marginBottom: 4 }}>
            {translate('Taxes')}
          </Title>
          <Text type="secondary">
            Manage tax rates applied across quotes, sales orders, and invoices.
          </Text>
        </div>

        <Table
          columns={columns}
          dataSource={taxes}
          rowKey={(record) => record._id}
          loading={loading}
          pagination={false}
          scroll={{ x: 'max-content' }}
        />
      </Space>

      <Modal
        open={modalOpen}
        title={editingTax ? translate('update') : translate('add_new_tax')}
        onCancel={() => {
          setModalOpen(false);
          setEditingTax(null);
          form.resetFields();
        }}
        onOk={handleSubmit}
        confirmLoading={saving}
        okText={editingTax ? translate('update') : translate('Save')}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <TaxForm isUpdateForm={Boolean(editingTax)} />
        </Form>
      </Modal>
    </>
  );
}
