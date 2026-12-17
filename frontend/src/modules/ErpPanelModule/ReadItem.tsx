import { useState, useEffect } from 'react';
import dayjs from 'dayjs';
import { Button, Row, Col, Descriptions, Statistic, Tag, Divider, Table } from 'antd';
import PageHeader from '@/components/PageHeader';
import {
  EditOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  CloseCircleOutlined,
  RetweetOutlined,
  MailOutlined,
} from '@ant-design/icons';

import { useSelector, useDispatch } from 'react-redux';
import useLanguage from '@/locale/useLanguage';
import { erp } from '@/redux/erp/actions';

import { generate as uniqueId } from 'shortid';

import { selectCurrentItem } from '@/redux/erp/selectors';

import { DOWNLOAD_BASE_URL } from '@/config/serverApiConfig';
import { useMoney, useDate } from '@/settings';
import { tagColor } from '@/utils/statusTagColor';
import useMail from '@/hooks/useMail';
import { useNavigate } from 'react-router-dom';

export default function ReadItem({ config, selectedItem }: any) {
  const translate = useLanguage();
  const { entity, ENTITY_NAME } = config;
  const dispatch: any = useDispatch();
  const navigate = useNavigate();

  const { moneyFormatter } = useMoney();
  const { dateFormat } = useDate();
  const { send, isLoading: mailInProgress }: any = useMail({ entity });

  const { result: currentResult }: any = useSelector(selectCurrentItem);

  const resetErp = {
    status: '',
    client: {
      name: '',
      email: '',
      phone: '',
      address: '',
    },
    subTotal: 0,
    taxTotal: 0,
    taxRate: 0,
    discount: 0,
    total: 0,
    credit: 0,
    number: 0,
    year: 0,
  };

  const [itemslist, setItemsList]: any = useState([]);
  const [currentErp, setCurrentErp]: any = useState(selectedItem ?? resetErp);
  const [client, setClient]: any = useState({});
  const [convertInProgress, setConvertInProgress] = useState(false);

  useEffect(() => {
    if (currentResult) {
      const { items, invoice, ...others } = currentResult;

      if (items) {
        setItemsList(items);
        setCurrentErp(currentResult);
      } else if (invoice?.items) {
        setItemsList(invoice.items);
        setCurrentErp({ ...invoice.items, ...others, ...invoice });
      }
    }
    return () => {
      setItemsList([]);
      setCurrentErp(resetErp);
    };
  }, [currentResult]);

  useEffect(() => {
    if (currentErp?.client) {
      setClient(currentErp.client);
    }
  }, [currentErp]);

  const handleConvert = async () => {
    if (!currentErp?._id || convertInProgress) return;
    setConvertInProgress(true);
    try {
      const res = await dispatch(erp.convert({ entity, id: currentErp._id }));
      if (res?.success && res?.result?._id) {
        navigate(`/invoice/read/${res.result._id}`);
      } else if (res?.result?._id) {
        dispatch(erp.read({ entity, id: currentErp._id }));
      }
    } finally {
      setConvertInProgress(false);
    }
  };

  const statusTags = [
    currentErp.status ? (
      <Tag key="status" color={tagColor(currentErp.status).color} style={{ marginInlineEnd: 0 }}>
        {translate(currentErp.status)}
      </Tag>
    ) : null,
    entity !== 'quote' && currentErp.paymentStatus ? (
      <Tag
        key="paymentStatus"
        color={tagColor(currentErp.paymentStatus).color}
        style={{ marginInlineEnd: 0 }}
      >
        {translate(currentErp.paymentStatus)}
      </Tag>
    ) : null,
  ].filter(Boolean);

  const extraActions = [
    <Button
      key="close"
      onClick={() => {
        navigate(`/${entity.toLowerCase()}`);
      }}
      icon={<CloseCircleOutlined />}
    >
      {translate('Close')}
    </Button>,
    <Button
      key="download"
      onClick={() => {
        window.open(`${DOWNLOAD_BASE_URL}${entity}/${entity}-${currentErp._id}.pdf`, '_blank');
      }}
      icon={<FilePdfOutlined />}
    >
      {translate('Download PDF')}
    </Button>,
    <Button
      key="mail"
      loading={mailInProgress}
      onClick={() => {
        send(currentErp._id);
      }}
      icon={<MailOutlined />}
    >
      {translate('Send by Email')}
    </Button>,
  ];

  if (entity === 'quote') {
    if (currentErp.convertedInvoice) {
      extraActions.push(
        <Button
          key="view-invoice"
          onClick={() => navigate(`/invoice/read/${currentErp.convertedInvoice}`)}
          icon={<FileTextOutlined />}
        >
          {translate('View Invoice')}
        </Button>
      );
    } else if (currentErp.status !== 'declined' && currentErp.status !== 'expired') {
      extraActions.push(
        <Button
          key="convert"
          loading={convertInProgress}
          onClick={handleConvert}
          icon={<RetweetOutlined />}
        >
          {translate('Convert to Invoice')}
        </Button>
      );
    }
  }

  extraActions.push(
    <Button
      key="edit"
      onClick={() => {
        dispatch(
          erp.currentAction({
            actionType: 'update',
            data: currentErp,
          })
        );
        navigate(`/${entity.toLowerCase()}/update/${currentErp._id}`);
      }}
      type="primary"
      icon={<EditOutlined />}
    >
      {translate('Edit')}
    </Button>
  );

  const itemColumns = [
    {
      title: translate('Product'),
      dataIndex: 'itemName',
      key: 'itemName',
      render: (_: any, item: any) => {
        const productLabel = item.productSnapshot ? item.productSnapshot.name : item.itemName;
        const productSku = item.product && item.product.sku ? ` (${item.product.sku})` : '';
        return (
          <div>
            <div style={{ fontWeight: 600 }}>
              {productLabel}
              {productSku}
            </div>
            {item.description && (
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{item.description}</div>
            )}
          </div>
        );
      },
    },
    {
      title: translate('Price'),
      dataIndex: 'price',
      key: 'price',
      align: 'right' as const,
      width: 140,
      render: (price: any) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          {moneyFormatter({ amount: price, currency_code: currentErp.currency })}
        </span>
      ),
    },
    {
      title: translate('Quantity'),
      dataIndex: 'quantity',
      key: 'quantity',
      align: 'right' as const,
      width: 110,
    },
    {
      title: translate('Total'),
      dataIndex: 'total',
      key: 'total',
      align: 'right' as const,
      width: 160,
      render: (total: any) => (
        <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
          {moneyFormatter({ amount: total, currency_code: currentErp.currency })}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        onBack={() => {
          navigate(`/${entity.toLowerCase()}`);
        }}
        title={`${ENTITY_NAME} # ${currentErp.number}${currentErp.year ? `/${currentErp.year}` : ''}`}
        ghost={false}
        tags={statusTags}
        extra={extraActions}
        style={{
          padding: '0 0 12px',
        }}
      >
        <div
          style={{
            background: '#fafbfd',
            border: '1px solid #edf0f5',
            borderRadius: 8,
            padding: '16px 20px',
          }}
        >
          <Row gutter={[24, 16]}>
            <Col xs={12} sm={6}>
              <Statistic
                title={translate('Status')}
                value={currentErp.status ? translate(currentErp.status) : '-'}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Statistic
                title={translate('Sub Total')}
                value={moneyFormatter({
                  amount: currentErp.subTotal,
                  currency_code: currentErp.currency,
                })}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Statistic
                title={translate('Total')}
                value={moneyFormatter({
                  amount: currentErp.total,
                  currency_code: currentErp.currency,
                })}
              />
            </Col>
            <Col xs={12} sm={6}>
              {entity === 'quote' ? (
                <Statistic
                  title={translate('Tax Total')}
                  value={moneyFormatter({
                    amount: currentErp.taxTotal,
                    currency_code: currentErp.currency,
                  })}
                />
              ) : (
                <Statistic
                  title={translate('Paid')}
                  value={moneyFormatter({
                    amount: currentErp.credit,
                    currency_code: currentErp.currency,
                  })}
                />
              )}
            </Col>
          </Row>
        </div>
      </PageHeader>

      <Divider dashed style={{ margin: '16px 0 20px' }} />

      <Descriptions
        title={`${translate('Client')} : ${currentErp?.client?.name || (currentErp?.isGuest ? 'Guest' : 'N/A')}`}
        column={{ xs: 1, sm: 2, md: 3 }}
        size="small"
      >
        <Descriptions.Item label={translate('Address')}>{client?.address || '-'}</Descriptions.Item>
        <Descriptions.Item label={translate('email')}>{client?.email || '-'}</Descriptions.Item>
        <Descriptions.Item label={translate('Phone')}>{client?.phone || '-'}</Descriptions.Item>
        <Descriptions.Item label={translate('Date')}>
          {currentErp?.date ? dayjs(currentErp.date).format(dateFormat) : '-'}
        </Descriptions.Item>
        <Descriptions.Item label={translate('Expire Date')}>
          {currentErp?.expiredDate ? dayjs(currentErp.expiredDate).format(dateFormat) : '-'}
        </Descriptions.Item>
        {currentErp?.notes && (
          <Descriptions.Item label={translate('Note')}>{currentErp.notes}</Descriptions.Item>
        )}
      </Descriptions>

      <Divider style={{ margin: '20px 0' }} />

      <Table
        columns={itemColumns}
        dataSource={itemslist}
        rowKey={(item: any, idx?: number) => item._id || String(idx ?? uniqueId())}
        pagination={false}
        size="middle"
        scroll={{ x: 'max-content' }}
      />

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 24 }}>
        <div
          style={{
            width: '100%',
            maxWidth: 340,
            padding: '16px 20px',
            background: '#fafbfd',
            border: '1px solid #edf0f5',
            borderRadius: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: '#475569' }}>{translate('Sub Total')} :</span>
            <span style={{ fontWeight: 600 }}>
              {moneyFormatter({ amount: currentErp.subTotal, currency_code: currentErp.currency })}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: '#475569' }}>
              {translate('Tax Total')} ({currentErp.taxRate || 0} %) :
            </span>
            <span style={{ fontWeight: 600 }}>
              {moneyFormatter({ amount: currentErp.taxTotal, currency_code: currentErp.currency })}
            </span>
          </div>
          {Number(currentErp.discount) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: '#475569' }}>{translate('Discount')} :</span>
              <span style={{ fontWeight: 600 }}>
                -{moneyFormatter({ amount: currentErp.discount, currency_code: currentErp.currency })}
              </span>
            </div>
          )}
          <Divider style={{ margin: '4px 0' }} />
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            <span>{translate('Total')} :</span>
            <span>
              {moneyFormatter({ amount: currentErp.total, currency_code: currentErp.currency })}
            </span>
          </div>
          {entity !== 'quote' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#475569' }}>{translate('Paid')} :</span>
                <span style={{ fontWeight: 600, color: '#16a34a' }}>
                  {moneyFormatter({
                    amount: currentErp.credit || 0,
                    currency_code: currentErp.currency,
                  })}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#475569' }}>{translate('Total Remaining')} :</span>
                <span style={{ fontWeight: 700 }}>
                  {moneyFormatter({
                    amount: Math.max(
                      0,
                      (currentErp.total || 0) -
                        (currentErp.credit || 0) -
                        (currentErp.discount || 0)
                    ),
                    currency_code: currentErp.currency,
                  })}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
