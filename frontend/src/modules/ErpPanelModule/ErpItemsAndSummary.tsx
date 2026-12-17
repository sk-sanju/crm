import { Button, Col, Divider, Form, Grid, Row } from 'antd';
import { PlusOutlined } from '@ant-design/icons';

import ItemRow from '@/modules/ErpPanelModule/ItemRow';
import MoneyInputFormItem from '@/components/MoneyInputFormItem';
import SelectAsync from '@/components/SelectAsync';
import useLanguage from '@/locale/useLanguage';

export default function ErpItemsAndSummary({
  addField,
  current,
  form,
  subTotal,
  taxRate,
  onTaxChange,
  taxTotal,
  total,
}: any) {
  const translate = useLanguage();
  const screens = Grid.useBreakpoint();
  const isDesktopRow = screens.md !== false;

  return (
    <>
      {isDesktopRow && (
        <Row gutter={[12, 8]} style={{ marginBottom: 8, fontWeight: 600, color: '#475569' }}>
          <Col md={5}>
            <span>{translate('Product')}</span>
          </Col>
          <Col md={4}>
            <span>{translate('Item Name') || translate('Item')}</span>
          </Col>
          <Col md={4}>
            <span>{translate('Description')}</span>
          </Col>
          <Col md={3}>
            <span>{translate('Quantity')}</span>
          </Col>
          <Col md={3} style={{ textAlign: 'right' }}>
            <span>{translate('Price')}</span>
          </Col>
          <Col md={4} style={{ textAlign: 'right' }}>
            <span>{translate('Total')}</span>
          </Col>
          <Col md={1} />
        </Row>
      )}

      <Form.List name="items">
        {(fields: any, { add, remove }: any) => (
          <>
            {fields.map((field: any) => (
              <ItemRow
                key={field.key}
                remove={remove}
                field={field}
                current={current}
                form={form}
              />
            ))}
            <Form.Item style={{ marginTop: 8, marginBottom: 0 }}>
              <Button
                type="dashed"
                onClick={() => add()}
                block
                icon={<PlusOutlined />}
                ref={addField}
              >
                {translate('Add field')}
              </Button>
            </Form.Item>
          </>
        )}
      </Form.List>

      <Divider dashed />

      <Row gutter={[24, 16]} align="top" justify="space-between">
        <Col xs={24} md={8}>
          <Form.Item style={{ marginBottom: 0 }}>
            <Button
              type="primary"
              htmlType="submit"
              icon={<PlusOutlined />}
              block={!isDesktopRow}
              style={isDesktopRow ? { minWidth: 160 } : undefined}
            >
              {translate('Save')}
            </Button>
          </Form.Item>
        </Col>

        <Col xs={24} md={14} lg={11}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: screens.sm === false ? 'minmax(95px, 1fr) minmax(130px, 1fr)' : 'minmax(150px, 1fr) minmax(150px, 190px)',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <span style={{ textAlign: screens.sm === false ? 'left' : 'right', fontWeight: 600 }}>
                {translate('Sub Total')} :
              </span>
              <MoneyInputFormItem readOnly value={subTotal} noMargin />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: screens.sm === false ? 'minmax(95px, 1fr) minmax(130px, 1fr)' : 'minmax(150px, 1fr) minmax(150px, 190px)',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <Form.Item
                name="taxRate"
                style={{ marginBottom: 0 }}
                rules={[
                  {
                    required: true,
                  },
                ]}
              >
                <SelectAsync
                  value={taxRate}
                  onChange={onTaxChange}
                  entity={'taxes'}
                  outputValue={'taxValue'}
                  displayLabels={['taxName']}
                  withRedirect={true}
                  urlToRedirect="/taxes"
                  redirectLabel={translate('Add New Tax')}
                  placeholder={translate('Select Tax Value')}
                />
              </Form.Item>
              <MoneyInputFormItem readOnly value={taxTotal} noMargin />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: screens.sm === false ? 'minmax(95px, 1fr) minmax(130px, 1fr)' : 'minmax(150px, 1fr) minmax(150px, 190px)',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <span style={{ textAlign: screens.sm === false ? 'left' : 'right', fontWeight: 700, fontSize: 15 }}>
                {translate('Total')} :
              </span>
              <MoneyInputFormItem readOnly value={total} noMargin />
            </div>
          </div>
        </Col>
      </Row>
    </>
  );
}

