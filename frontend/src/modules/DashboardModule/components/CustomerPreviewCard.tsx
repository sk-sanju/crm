import { Statistic, Progress, Divider, Spin } from 'antd';
import { ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';
import useLanguage from '@/locale/useLanguage';

export default function CustomerPreviewCard({
  isLoading = false,
  activeCustomer = 0,
  newCustomer = 0,
}: any) {
  const translate = useLanguage();
  return (
    <div className="whiteBox shadow pad20" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <h3 style={{ color: '#22075e', marginBottom: 24, marginTop: 0, fontSize: 'large', textAlign: 'center' }}>
        {translate('Customers')}
      </h3>

      {isLoading ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spin />
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
          }}
        >
          <Progress type="dashboard" percent={newCustomer} size={148} />
          <p style={{ marginTop: 12, marginBottom: 0 }}>{translate('New Customer this Month')}</p>
          <Divider style={{ margin: '16px 0' }} />
          <Statistic
            title={translate('Active Customer')}
            value={activeCustomer}
            precision={2}
            styles={{
              content: { color: activeCustomer === 0 ? '#000000' : '#333' },
            }}
            prefix={
              activeCustomer > 0 ? (
                <ArrowUpOutlined />
              ) : activeCustomer < 0 ? (
                <ArrowDownOutlined />
              ) : null
            }
            suffix="%"
          />
        </div>
      )}
    </div>
  );
}
