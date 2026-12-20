import { useState } from 'react';
import { Layout, Typography } from 'antd';
import logo from '@/style/images/xenotrix-crm-erp.svg';
import {
  getCachedCompanyLogoRaw,
  getCachedCompanyName,
  resolveCompanyDisplayName,
  resolveCustomCompanyLogoUrl,
} from '@/utils/companyBranding';

const { Content } = Layout;
const { Title, Text } = Typography;

export default function SideContent() {
  const customLogoUrl = resolveCustomCompanyLogoUrl(getCachedCompanyLogoRaw());
  const companyName = resolveCompanyDisplayName(getCachedCompanyName());
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const activeLogo = customLogoUrl && !logoLoadFailed ? customLogoUrl : logo;

  return (
    <Content
      style={{
        padding: '150px 30px 30px',
        width: '100%',
        maxWidth: '450px',
        margin: '0 auto',
      }}
      className="sideContent"
    >
      <div style={{ width: '100%' }}>
        <img
          src={activeLogo}
          alt={companyName}
          onError={() => {
            if (customLogoUrl) setLogoLoadFailed(true);
          }}
          style={{
            margin: '0 0 40px',
            display: 'block',
            height: 56,
            width: customLogoUrl && !logoLoadFailed ? 'auto' : 260,
            maxWidth: 260,
            objectFit: 'contain',
            borderRadius: customLogoUrl && !logoLoadFailed ? 8 : undefined,
          }}
        />

        <Title level={1} style={{ fontSize: 28 }}>
          {companyName}
        </Title>
        <Text>
          Enterprise ERP, CRM &amp; Point of Sale Platform — Accounting, Invoicing, Inventory &amp; Customer Management.
        </Text>

        <div className="space20"></div>
      </div>
    </Content>
  );
}
