import { useState, useEffect, useRef } from 'react';
import dayjs from 'dayjs';
import { Form, Input, InputNumber, Select, Divider, Row, Col, DatePicker } from 'antd';

import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import ErpItemsAndSummary from '@/modules/ErpPanelModule/ErpItemsAndSummary';

import { selectFinanceSettings } from '@/redux/settings/selectors';
import { useDate } from '@/settings';
import useLanguage from '@/locale/useLanguage';

import calculate from '@/utils/calculate';
import { useSelector } from 'react-redux';

export default function QuoteForm({ subTotal = 0, current = null, form }: any) {
  const { last_quote_number }: any = useSelector(selectFinanceSettings);

  if (last_quote_number === undefined) {
    return <></>;
  }

  return <LoadQuoteForm subTotal={subTotal} current={current} form={form} />;
}

function LoadQuoteForm({ subTotal = 0, current = null, form }: any) {
  const translate = useLanguage();
  const { dateFormat } = useDate();
  const { last_quote_number }: any = useSelector(selectFinanceSettings);
  const [lastNumber, setLastNumber]: any = useState(() => last_quote_number + 1);

  const [total, setTotal]: any = useState(0);
  const [taxRate, setTaxRate]: any = useState(0);
  const [taxTotal, setTaxTotal]: any = useState(0);
  const [currentYear, setCurrentYear]: any = useState(() => new Date().getFullYear());
  const handelTaxChange = (value: any) => {
    setTaxRate(value / 100);
  };

  useEffect(() => {
    if (current) {
      const { taxRate = 0, year, number } = current;
      setTaxRate(taxRate / 100);
      setCurrentYear(year);
      setLastNumber(number);
    }
  }, [current]);
  useEffect(() => {
    const currentTotal = calculate.add(calculate.multiply(subTotal, taxRate), subTotal);
    setTaxTotal(Number.parseFloat(calculate.multiply(subTotal, taxRate) as any));
    setTotal(Number.parseFloat(currentTotal as any));
  }, [subTotal, taxRate]);

  const addField: any = useRef(false);

  useEffect(() => {
    if (!current && addField.current) {
      addField.current.click();
    }
  }, []);

  return (
    <>
      <Row gutter={[16, 0]}>
        <Col xs={24} sm={24} md={8}>
          <Form.Item
            name="client"
            label={translate('Client')}
            rules={[
              {
                required: true,
              },
            ]}
          >
            <AutoCompleteAsync
              entity={'client'}
              displayLabels={['name']}
              searchFields={'name'}
              redirectLabel={'Add New Client'}
              withRedirect
              urlToRedirect={'/customer'}
            />
          </Form.Item>
        </Col>
        <Col xs={12} sm={8} md={5}>
          <Form.Item
            label={translate('number')}
            name="number"
            initialValue={lastNumber}
            rules={[
              {
                required: true,
              },
            ]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={12} sm={8} md={5}>
          <Form.Item
            label={translate('year')}
            name="year"
            initialValue={currentYear}
            rules={[
              {
                required: true,
              },
            ]}
          >
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={24} sm={8} md={6}>
          <Form.Item
            label={translate('status')}
            name="status"
            rules={[
              {
                required: false,
              },
            ]}
            initialValue={'draft'}
          >
            <Select
              options={[
                { value: 'draft', label: translate('Draft') },
                { value: 'pending', label: translate('Pending') },
                { value: 'sent', label: translate('Sent') },
                { value: 'accepted', label: translate('Accepted') },
                { value: 'declined', label: translate('Declined') },
              ]}
            />
          </Form.Item>
        </Col>

        <Col xs={24} sm={12} md={6}>
          <Form.Item
            name="date"
            label={translate('Date')}
            rules={[
              {
                required: true,
                type: 'object',
              },
            ]}
            initialValue={dayjs()}
          >
            <DatePicker style={{ width: '100%' }} format={dateFormat} />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Form.Item
            name="expiredDate"
            label={translate('Expire Date')}
            rules={[
              {
                required: true,
                type: 'object',
              },
            ]}
            initialValue={dayjs().add(30, 'days')}
          >
            <DatePicker style={{ width: '100%' }} format={dateFormat} />
          </Form.Item>
        </Col>
        <Col xs={24} sm={24} md={12}>
          <Form.Item label={translate('Note')} name="notes">
            <Input />
          </Form.Item>
        </Col>
      </Row>
      <Divider dashed />
      <ErpItemsAndSummary
        addField={addField}
        current={current}
        form={form}
        subTotal={subTotal}
        taxRate={taxRate}
        onTaxChange={handelTaxChange}
        taxTotal={taxTotal}
        total={total}
      />
    </>
  );
}
