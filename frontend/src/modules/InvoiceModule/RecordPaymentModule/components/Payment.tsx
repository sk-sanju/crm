import { useState, useEffect } from 'react';

import { Button, Row, Col, Descriptions, Tag, Divider } from 'antd';
import PageHeader from '@/components/PageHeader';
import { FileTextOutlined, CloseCircleOutlined } from '@ant-design/icons';

import { generate as uniqueId } from 'shortid';

import { useMoney } from '@/settings';

import RecordPayment from './RecordPayment';
import useLanguage from '@/locale/useLanguage';

import { useNavigate } from 'react-router-dom';

export default function Payment({ config, currentItem }: any) {
  const translate = useLanguage();
  const { entity, ENTITY_NAME } = config;

  const money = useMoney();
  const navigate = useNavigate();

  const [itemslist, setItemsList]: any = useState([]);
  const [currentErp, setCurrentErp]: any = useState(currentItem);

  const [client, setClient]: any = useState({});
  useEffect(() => {
    if (currentErp?.client) {
      setClient(currentErp.client);
    }
  }, [currentErp]);

  useEffect(() => {
    const controller = new AbortController();
    if (currentItem) {
      const { items } = currentItem;

      setItemsList(items);
      setCurrentErp(currentItem);
    }
    return () => controller.abort();
  }, [currentItem]);

  return (
    <>
      <PageHeader
        onBack={() => navigate(`/${entity.toLowerCase()}`)}
        title={`Record Payment for ${ENTITY_NAME} # ${currentErp.number}/${
          currentErp.year || ''
        }`}
        ghost={false}
        tags={<span>{currentErp.paymentStatus && translate(currentErp.paymentStatus)}</span>}
        extra={[
          <Button
            key={`${uniqueId()}`}
            onClick={() => {
              navigate(`/${entity.toLowerCase()}`);
            }}
            icon={<CloseCircleOutlined />}
          >
            {translate('Cancel')}
          </Button>,
          <Button
            key={`${uniqueId()}`}
            onClick={() => navigate(`/invoice/read/${currentErp._id}`)}
            icon={<FileTextOutlined />}
          >
            {translate('Show Invoice')}
          </Button>,
        ]}
        style={{
          padding: '0 0 12px',
        }}
      />
      <Divider dashed />
      <Row gutter={[32, 24]} align="top">
        <Col xs={24} md={12}>
          <RecordPayment config={config} />
        </Col>
        <Col xs={24} md={12}>
          <Descriptions title={`${translate('Client')} : ${currentErp.client?.name || ''}`} column={1}>
            <Descriptions.Item label={translate('email')}>{client.email}</Descriptions.Item>
            <Descriptions.Item label={translate('phone')}>{client.phone}</Descriptions.Item>
            <Descriptions.Item label={translate('payment status')}>
              <span>{currentErp.paymentStatus && translate(currentErp.paymentStatus)}</span>
            </Descriptions.Item>
            <Descriptions.Item label={translate('sub total')}>
              {money.moneyFormatter({
                amount: currentErp.subTotal,
                currency_code: currentErp.currency,
              })}
            </Descriptions.Item>
            <Descriptions.Item label={translate('total')}>
              {money.moneyFormatter({
                amount: currentErp.total,
                currency_code: currentErp.currency,
              })}
            </Descriptions.Item>
            <Descriptions.Item label={translate('discount')}>
              {money.moneyFormatter({
                amount: currentErp.discount,
                currency_code: currentErp.currency,
              })}
            </Descriptions.Item>
            <Descriptions.Item label={translate('Paid')}>
              {money.moneyFormatter({
                amount: currentErp.credit,
                currency_code: currentErp.currency,
              })}
            </Descriptions.Item>
          </Descriptions>
        </Col>
      </Row>
    </>
  );
}
