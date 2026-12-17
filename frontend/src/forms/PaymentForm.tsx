import React from 'react';
import dayjs from 'dayjs';
import { Form, Input, InputNumber, Row, Col, DatePicker } from 'antd';
import SelectAsync from '@/components/SelectAsync';
import { useMoney, useDate } from '@/settings';

import useLanguage from '@/locale/useLanguage';

export default function PaymentForm({ maxAmount = null, isUpdateForm = false }: any) {
  const translate = useLanguage();
  const { TextArea } = Input;
  const money = useMoney();
  const { dateFormat } = useDate();
  return (
    <Row gutter={[16, 0]}>
      <Col xs={24} sm={12}>
        <Form.Item
          label={translate('number')}
          name="number"
          initialValue={1}
          rules={[
            {
              required: true,
            },
          ]}
        >
          <InputNumber min={1} style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12}>
        <Form.Item
          name="date"
          label={translate('date')}
          rules={[
            {
              required: true,
              type: 'object',
            },
          ]}
          initialValue={dayjs().add(30, 'days')}
        >
          <DatePicker format={dateFormat} style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12}>
        <Form.Item label={translate('amount')} name="amount" rules={[{ required: true }]}>
          <InputNumber
            className="moneyInput"
            min={0}
            controls={false}
            max={maxAmount}
            style={{ width: '100%' }}
            addonAfter={money.currency_position === 'after' ? money.currency_symbol : undefined}
            addonBefore={money.currency_position === 'before' ? money.currency_symbol : undefined}
          />
        </Form.Item>
      </Col>
      <Col xs={24} sm={12}>
        <Form.Item
          label={translate('payment Mode')}
          name="paymentMode"
          rules={[
            {
              required: true,
            },
          ]}
        >
          <SelectAsync
            entity={'paymentmode'}
            displayLabels={['name']}
            withRedirect={true}
            urlToRedirect="/payment/mode"
            redirectLabel="Add Payment Mode"
          />
        </Form.Item>
      </Col>
      <Col xs={24}>
        <Form.Item label={translate('Reference')} name="ref">
          <Input />
        </Form.Item>
      </Col>
      <Col xs={24}>
        <Form.Item label={translate('Description')} name="description">
          <TextArea rows={3} />
        </Form.Item>
      </Col>
    </Row>
  );
}
