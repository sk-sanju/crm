import { useState } from 'react';
import { DatePicker, Input, Form, Select, InputNumber, Switch, Tag, Button, Space, Card, Row, Col } from 'antd';

import { CloseOutlined, CheckOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import useLanguage from '@/locale/useLanguage';
import { useMoney, useDate } from '@/settings';
import { request } from '@/request';
import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import SelectAsync from '@/components/SelectAsync';

import { countryList } from '@/utils/countryList';

const fieldValidationTypes: Record<string, any> = {
  string: 'string',
  textarea: 'string',
  number: 'number',
  phone: 'string',
  url: 'url',
  website: 'url',
  email: 'email',
};

export default function DynamicForm({ fields, isUpdateForm = false }: any) {
  const [feedback, setFeedback]: any = useState();

  return (
    <div>
      {Object.keys(fields).map((key: any) => {
        const field = { ...fields[key], name: key, label: fields[key].label || key };

        if ((isUpdateForm && !field.disableForUpdate) || !field.disableForForm) {
          if (field.hasFeedback) {
            return (
              <FormElement
                feedback={feedback}
                setFeedback={setFeedback}
                isUpdateForm={isUpdateForm}
                key={key}
                field={field}
              />
            );
          }
          if (feedback && field.feedback) {
            if (feedback == field.feedback) {
              return <FormElement isUpdateForm={isUpdateForm} key={key} field={field} />;
            }
            return null;
          }
          return <FormElement isUpdateForm={isUpdateForm} key={key} field={field} />;
        }
        return null;
      })}
    </div>
  );
}

function buildFieldControl(
  field: any,
  {
    translate,
    money,
    dateFormat,
    feedback,
    setFeedback,
    onAsyncProductChange,
  }: {
    translate: (key: string) => string;
    money: any;
    dateFormat: string;
    feedback?: any;
    setFeedback?: (val: any) => void;
    onAsyncProductChange?: (productId: any) => void;
  }
) {
  const { TextArea } = Input;

  switch (field.type) {
    case 'select':
      return (
        <Select showSearch={field.showSearch} style={{ width: '100%' }}>
          {field.options?.map((option: any) => (
            <Select.Option key={String(option.value)} value={option.value}>
              {option.label}
            </Select.Option>
          ))}
        </Select>
      );
    case 'selectWithTranslation':
      return (
        <Select style={{ width: '100%' }}>
          {field.options?.map((option: any) => (
            <Select.Option key={String(option.value)} value={option.value}>
              <Tag bordered={false} color={option.color}>
                {translate(option.label)}
              </Tag>
            </Select.Option>
          ))}
        </Select>
      );
    case 'selectWithFeedback':
      return (
        <Select
          onSelect={(value: any) => setFeedback?.(value)}
          value={feedback}
          style={{ width: '100%' }}
        >
          {field.options?.map((option: any) => (
            <Select.Option key={String(option.value)} value={option.value}>
              {translate(option.label)}
            </Select.Option>
          ))}
        </Select>
      );
    case 'color':
      return (
        <Select
          showSearch
          filterOption={(input: any, option: any) =>
            (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
          }
          filterSort={(optionA: any, optionB: any) =>
            (optionA?.label ?? '').toLowerCase().startsWith((optionB?.label ?? '').toLowerCase())
          }
          style={{ width: '100%' }}
        >
          {field.options?.map((option: any) => (
            <Select.Option key={String(option.value)} value={option.value} label={option.label}>
              <Tag bordered={false} color={option.color}>
                {option.label}
              </Tag>
            </Select.Option>
          ))}
        </Select>
      );
    case 'tag':
      return (
        <Select style={{ width: '100%' }}>
          {field.options?.map((option: any) => (
            <Select.Option key={String(option.value)} value={option.value}>
              <Tag bordered={false} color={option.color}>
                {translate(option.label)}
              </Tag>
            </Select.Option>
          ))}
        </Select>
      );
    case 'country':
      return (
        <Select
          showSearch
          optionFilterProp="children"
          filterOption={(input: any, option: any) =>
            (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
          }
          filterSort={(optionA: any, optionB: any) =>
            (optionA?.label ?? '').toLowerCase().startsWith((optionB?.label ?? '').toLowerCase())
          }
          style={{ width: '100%' }}
        >
          {countryList.map((language: any) => (
            <Select.Option
              key={language.value}
              value={language.value}
              label={translate(language.label)}
            >
              {language?.icon && language?.icon + ' '}
              {translate(language.label)}
            </Select.Option>
          ))}
        </Select>
      );
    case 'search':
      return (
        <AutoCompleteAsync
          entity={field.entity}
          displayLabels={field.displayLabels}
          searchFields={field.searchFields}
          outputValue={field.outputValue}
          withRedirect={field.withRedirect}
          urlToRedirect={field.urlToRedirect}
          redirectLabel={field.redirectLabel}
          placeholder={field.placeholder}
          allowClear={!field.required}
          onChange={onAsyncProductChange}
        />
      );
    case 'async':
      return (
        <SelectAsync
          entity={field.entity}
          displayLabels={field.displayLabels}
          outputValue={field.outputValue}
          loadDefault={field.loadDefault}
          withRedirect={field.withRedirect}
          urlToRedirect={field.urlToRedirect}
          redirectLabel={field.redirectLabel || 'Add New'}
          placeholder={field.placeholder}
          allowClear={!field.required}
        />
      );
    case 'url':
      return <Input addonBefore="http://" autoComplete="off" placeholder="www.example.com" />;
    case 'textarea':
      return <TextArea rows={field.rows ?? 3} />;
    case 'email':
      return <Input autoComplete="off" placeholder="email@example.com" />;
    case 'number':
      return <InputNumber style={{ width: '100%' }} placeholder={field.placeholder} />;
    case 'phone':
      return <Input style={{ width: '100%' }} placeholder="+91 98765 43210" />;
    case 'boolean':
      return <Switch checkedChildren={<CheckOutlined />} unCheckedChildren={<CloseOutlined />} />;
    case 'date':
      return (
        <DatePicker
          placeholder={translate('select_date')}
          style={{ width: '100%' }}
          format={dateFormat}
        />
      );
    case 'currency':
      return (
        <InputNumber
          className="moneyInput"
          style={{ width: '100%' }}
          min={0}
          controls={false}
          addonAfter={money.currency_position === 'after' ? money.currency_symbol : undefined}
          addonBefore={money.currency_position === 'before' ? money.currency_symbol : undefined}
        />
      );
    case 'string':
    default:
      return (
        <Input
          autoComplete="off"
          maxLength={field.maxLength}
          placeholder={field.placeholder}
        />
      );
  }
}

function resolveInitialValue(field: any) {
  if (field.defaultValue !== undefined) return field.defaultValue;
  if (field.default !== undefined) return field.default;
  if (field.type === 'boolean' && field.name === 'enabled') return true;
  return undefined;
}

function FormElement({ field, feedback, setFeedback, isUpdateForm }: any) {
  const translate = useLanguage();
  const money = useMoney();
  const { dateFormat } = useDate();
  const form = Form.useFormInstance();

  if (field.type === 'array') {
    const isSubFieldMap =
      field.fields && typeof field.fields === 'object' && !('type' in field.fields);

    if (isSubFieldMap) {
      const subEntries = Object.entries(field.fields).filter(
        ([, subSpec]: any) => (isUpdateForm && !subSpec.disableForUpdate) || !subSpec.disableForForm
      );

      const handleSubProductSelect = async (rowIndex: number, productId: any) => {
        if (!form) return;
        form.setFieldValue([field.name, rowIndex, 'product'], productId);
        if (!productId || typeof productId !== 'string') return;
        try {
          const response = await request.read({ entity: 'product', id: productId });
          const product = response?.result as
            | { _id?: string; name?: string; description?: string; price?: number }
            | undefined;
          if (product && product._id) {
            if ('itemName' in field.fields) {
              form.setFieldValue([field.name, rowIndex, 'itemName'], product.name || '');
            }
            if ('description' in field.fields) {
              form.setFieldValue([field.name, rowIndex, 'description'], product.description || '');
            }
            if ('price' in field.fields) {
              form.setFieldValue([field.name, rowIndex, 'price'], Number(product.price) || 0);
            }
          }
        } catch {
          // Leave manual fields editable if read fails.
        }
      };

      const defaultRow = Object.fromEntries(
        subEntries
          .map(([k, spec]: any) => [k, resolveInitialValue({ ...spec, name: k })])
          .filter(([, v]) => v !== undefined)
      );

      return (
        <Form.Item label={translate(field.label)} required={field.required}>
          <Form.List
            name={field.name}
            initialValue={!isUpdateForm ? [defaultRow] : undefined}
          >
            {(rowFields, { add, remove }) => (
              <Space direction="vertical" style={{ width: '100%' }} size="small">
                {rowFields.map((rowField) => (
                  <Card
                    key={rowField.key}
                    size="small"
                    styles={{ body: { padding: '12px 12px 4px' } }}
                    extra={
                      rowFields.length > 1 && (
                        <Button
                          type="text"
                          danger
                          size="small"
                          icon={<DeleteOutlined />}
                          onClick={() => remove(rowField.name)}
                        />
                      )
                    }
                    title={`#${rowField.name + 1}`}
                  >
                    <Row gutter={8}>
                      {subEntries.map(([subKey, rawSpec]: any) => {
                        const subSpec = {
                          ...rawSpec,
                          name: subKey,
                          label: rawSpec.label || subKey,
                        };
                        const isWide = subSpec.type === 'textarea' || subSpec.type === 'search';
                        return (
                          <Col span={isWide ? 24 : 12} key={subKey}>
                            <Form.Item
                              label={translate(subSpec.label)}
                              name={[rowField.name, subKey]}
                              initialValue={resolveInitialValue(subSpec)}
                              valuePropName={subSpec.type === 'boolean' ? 'checked' : 'value'}
                              rules={[
                                {
                                  required: subSpec.required || false,
                                  type: fieldValidationTypes[subSpec.type] ?? 'any',
                                },
                              ]}
                            >
                              {buildFieldControl(subSpec, {
                                translate,
                                money,
                                dateFormat,
                                onAsyncProductChange:
                                  subSpec.type === 'search' &&
                                  String(subSpec.entity || '').toLowerCase() === 'product'
                                    ? (val) => handleSubProductSelect(rowField.name, val)
                                    : undefined,
                              })}
                            </Form.Item>
                          </Col>
                        );
                      })}
                    </Row>
                  </Card>
                ))}
                <Button
                  type="dashed"
                  onClick={() => add(defaultRow)}
                  block
                  icon={<PlusOutlined />}
                >
                  {translate('Add field')}
                </Button>
              </Space>
            )}
          </Form.List>
        </Form.Item>
      );
    }

    return (
      <Form.Item
        label={translate(field.label)}
        name={field.name}
        initialValue={resolveInitialValue(field)}
        rules={[
          {
            required: field.required || false,
            type: fieldValidationTypes[field.type] ?? 'any',
          },
        ]}
      >
        <Select mode="multiple" style={{ width: '100%' }}>
          {field.options?.map((option: any) => (
            <Select.Option key={String(option.value)} value={option.value}>
              {option.label}
            </Select.Option>
          ))}
        </Select>
      </Form.Item>
    );
  }

  return (
    <Form.Item
      label={translate(field.label)}
      name={field.name}
      initialValue={resolveInitialValue(field)}
      rules={[
        {
          required: field.required || false,
          type: fieldValidationTypes[field.type] ?? 'any',
        },
      ]}
      valuePropName={field.type === 'boolean' ? 'checked' : 'value'}
    >
      {buildFieldControl(field, {
        translate,
        money,
        dateFormat,
        feedback,
        setFeedback,
      })}
    </Form.Item>
  );
}
