import { useState, useEffect } from 'react';
import { Form, Input, InputNumber, Row, Col, Button, Grid } from 'antd';

import { DeleteOutlined } from '@ant-design/icons';
import { useMoney } from '@/settings';
import calculate from '@/utils/calculate';
import useLanguage from '@/locale/useLanguage';

import { request } from '@/request';

import AutoCompleteAsync from '@/components/AutoCompleteAsync';

export default function ItemRow({ field, remove, current = null, form }: any) {
  const translate = useLanguage();
  const [totalState, setTotal]: any = useState(undefined);
  const [price, setPrice]: any = useState(0);
  const [quantity, setQuantity]: any = useState(0);

  // Auto-filled values when a product is selected
  const [autoFill, setAutoFill]: any = useState({ itemName: '', description: '', price: '' });
  const [productInfo, setProductInfo]: any = useState(null);

  // Local controlled state for auto-fillable fields (synced to form)
  const [localItemName, setLocalItemName]: any = useState('');
  const [localDescription, setLocalDescription]: any = useState('');
  const [localPrice, setLocalPrice]: any = useState('');

  const money = useMoney();
  const screens = Grid.useBreakpoint();
  const isStacked = screens.md === false;
  const updateQt = (value: any) => {
    setQuantity(value);
  };
  const updatePrice = (value: any) => {
    setPrice(value);
  };

  // Initialize from current (read/update mode)
  useEffect(() => {
    if (current) {
      const { items, invoice } = current;
      const list = invoice || items;
      const rowIndex = field.fieldKey ?? field.name;
      const item = Array.isArray(list) ? list[rowIndex] ?? list[field.name] : undefined;

      if (item) {
        setQuantity(item.quantity);
        setPrice(item.price);
        setAutoFill({
          itemName: item.itemName || '',
          description: item.description || '',
          price: item.price ?? '',
        });
        setLocalItemName(item.itemName || '');
        setLocalDescription(item.description || '');
        setLocalPrice(item.price ?? '');
        if (item.product && typeof item.product === 'object') {
          setProductInfo(item.product);
        }
      }
    }
  }, [current]);

  // Sync autoFill (from product selection) into local state
  useEffect(() => {
    setLocalItemName(autoFill.itemName || '');
    setLocalDescription(autoFill.description || '');
    setLocalPrice(autoFill.price || '');
  }, [autoFill]);

  // Form.List exposes `field.name` as the row index; form APIs need the full path.
  const namePath = (key: any) => ['items', field.name, key];

  // Sync local state to the form so submitted values include auto-filled data
  useEffect(() => {
    if (!form) return;
    form.setFieldValue(namePath('itemName'), localItemName || '');
    form.setFieldValue(namePath('description'), localDescription || '');
    form.setFieldValue(namePath('price'), localPrice === '' ? undefined : Number(localPrice));
  }, [localItemName, localDescription, localPrice, form, field.name]);

  useEffect(() => {
    const currentTotal = calculate.multiply(price, quantity);
    setTotal(currentTotal);
  }, [price, quantity]);

  // Resolve selected product details and auto-fill itemName / price / description
  const handleProductChange = async (productId: any) => {
    if (!productId) {
      setAutoFill({ itemName: '', description: '', price: '' });
      setProductInfo(null);
      setLocalItemName('');
      setLocalDescription('');
      setLocalPrice('');
      setPrice(0);
      if (form) {
        form.setFieldValue(namePath('product'), undefined);
        form.setFieldValue(namePath('itemName'), '');
        form.setFieldValue(namePath('description'), '');
        form.setFieldValue(namePath('price'), undefined);
      }
      return;
    }
    try {
      const response = await request.read({ entity: 'product', id: productId });
      if (response && response.result) {
        const product = (response.result as { _id?: string; name?: string; description?: string; price?: number }) ?? {};
        setAutoFill({
          itemName: product.name || '',
          description: product.description || '',
          price: String(product.price || 0),
        });
        setProductInfo(product);
        setLocalItemName(product.name || '');
        setLocalDescription(product.description || '');
        setLocalPrice(String(product.price || 0));
        setPrice(product.price || 0);
        if (form) {
          form.setFieldValue(namePath('product'), product._id);
          form.setFieldValue(namePath('itemName'), product.name || '');
          form.setFieldValue(namePath('description'), product.description || '');
          form.setFieldValue(namePath('price'), product.price || 0);
        }
      }
    } catch (error) {
      // ignore read errors; user can still type manually
    }
  };

  return (
    <Row
      gutter={[12, 8]}
      align="top"
      style={
        isStacked
          ? {
              marginBottom: 12,
              padding: 12,
              borderRadius: 8,
              border: '1px solid #edf0f5',
              background: '#fafbfd',
            }
          : { marginBottom: 8 }
      }
    >
      <Col xs={24} md={5}>
        <Form.Item
          name={[field.name, 'product']}
          style={{ marginBottom: productInfo && productInfo.trackStock !== false ? 4 : 8 }}
        >
          <AutoCompleteAsync
            entity={'product'}
            displayLabels={['name', 'sku']}
            searchFields={'name,sku'}
            outputValue={'_id'}
            withRedirect
            urlToRedirect="/product"
            redirectLabel="Add New Product"
            placeholder={translate('Select product')}
            onChange={handleProductChange}
          />
        </Form.Item>
        {productInfo && productInfo.trackStock !== false && (
          <div style={{ fontSize: 11, marginBottom: 4 }}>
            {`Available: ${productInfo.availableQuantity ?? productInfo.stockQuantity}`}
            {productInfo.availableQuantity != null &&
              productInfo.availableQuantity <= (productInfo.minStock || 0) &&
              productInfo.availableQuantity > 0 && (
                <span style={{ color: '#faad14', marginLeft: 6 }}>⚠ Low stock</span>
              )}
            {productInfo.availableQuantity != null &&
              productInfo.availableQuantity <= 0 && (
                <span style={{ color: '#f5222d', marginLeft: 6 }}>⛔ Out of stock</span>
              )}
          </div>
        )}
      </Col>
      <Col xs={24} md={4}>
        <Form.Item
          name={[field.name, 'itemName']}
          style={{ marginBottom: 8 }}
          rules={[
            {
              required: true,
              message: 'Missing Item Name',
            },
            {
              pattern: /^(?!\s*$)[\s\S]+$/,
              message: 'Item Name must contain alphanumeric or special characters',
            },
          ]}
        >
          <Input
            placeholder={translate('Item Name') || 'Item Name'}
            value={localItemName}
            onChange={(e: any) => setLocalItemName(e.target.value)}
          />
        </Form.Item>
      </Col>
      <Col xs={24} md={4}>
        <Form.Item name={[field.name, 'description']} style={{ marginBottom: 8 }}>
          <Input
            placeholder={translate('Description') || 'Description'}
            value={localDescription}
            onChange={(e: any) => setLocalDescription(e.target.value)}
          />
        </Form.Item>
      </Col>
      <Col xs={12} md={3}>
        <Form.Item
          name={[field.name, 'quantity']}
          label={isStacked ? translate('Quantity') : undefined}
          style={{ marginBottom: 8 }}
          rules={[{ required: true }]}
        >
          <InputNumber style={{ width: '100%' }} min={0} placeholder="0" onChange={updateQt} />
        </Form.Item>
      </Col>
      <Col xs={12} md={3}>
        <Form.Item
          name={[field.name, 'price']}
          label={isStacked ? translate('Price') : undefined}
          style={{ marginBottom: 8 }}
          rules={[{ required: true }]}
        >
          <InputNumber
            className="moneyInput"
            placeholder="0.00"
            onChange={(val: any) => {
              setPrice(val);
              setLocalPrice(val == null ? '' : String(val));
            }}
            min={0}
            controls={false}
            value={localPrice === '' ? undefined : Number(localPrice)}
            addonAfter={money.currency_position === 'after' ? money.currency_symbol : undefined}
            addonBefore={money.currency_position === 'before' ? money.currency_symbol : undefined}
          />
        </Form.Item>
      </Col>
      <Col xs={20} md={4}>
        <Form.Item
          name={[field.name, 'total']}
          label={isStacked ? translate('Total') : undefined}
          style={{ marginBottom: 8 }}
        >
          <InputNumber
            readOnly
            className="moneyInput"
            value={totalState}
            min={0}
            controls={false}
            addonAfter={money.currency_position === 'after' ? money.currency_symbol : undefined}
            addonBefore={money.currency_position === 'before' ? money.currency_symbol : undefined}
            formatter={(value: any) =>
              money.amountFormatter({ amount: value, currency_code: money.currency_code })
            }
          />
        </Form.Item>
      </Col>
      <Col
        xs={4}
        md={1}
        style={{
          display: 'flex',
          alignItems: isStacked ? 'flex-end' : 'center',
          justifyContent: 'center',
          height: isStacked ? 'auto' : 32,
          paddingBottom: isStacked ? 12 : 0,
        }}
      >
        <Button
          type="text"
          danger
          size="small"
          aria-label="Remove item"
          icon={<DeleteOutlined />}
          onClick={() => remove(field.name)}
        />
      </Col>
    </Row>
  );
}
