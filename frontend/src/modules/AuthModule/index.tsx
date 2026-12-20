import { useState } from 'react';
import useLanguage from '@/locale/useLanguage';

import { Layout, Col, Divider, Grid, Typography } from 'antd';

import AuthLayout from '@/layout/AuthLayout';
import SideContent from './SideContent';
import {
  getCachedCompanyLogoRaw,
  getCachedCompanyName,
  resolveCompanyDisplayName,
  resolveCustomCompanyLogoUrl,
} from '@/utils/companyBranding';

import logo from '@/style/images/xenotrix-crm-erp.svg';

const { Content } = Layout;
const { Title } = Typography;

const AuthModule = ({ authContent, AUTH_TITLE, isForRegistre = false }: any) => {
  const translate = useLanguage();
  const screens = Grid.useBreakpoint();
  const isCompact = screens.md === false;
  const customLogoUrl = resolveCustomCompanyLogoUrl(getCachedCompanyLogoRaw());
  const companyName = resolveCompanyDisplayName(getCachedCompanyName());
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const activeLogo = customLogoUrl && !logoLoadFailed ? customLogoUrl : logo;

  return (
    <AuthLayout sideContent={<SideContent />}>
      <Content
        style={{
          padding: isCompact
            ? '28px 16px'
            : isForRegistre
              ? '40px 30px 30px'
              : '100px 30px 30px',
          maxWidth: '440px',
          width: '100%',
          margin: '0 auto',
        }}
      >
        <Col xs={{ span: 24 }} sm={{ span: 24 }} md={{ span: 0 }} span={0}>
          <img
            src={activeLogo}
            alt={companyName}
            onError={() => {
              if (customLogoUrl) setLogoLoadFailed(true);
            }}
            style={{
              margin: '0px auto 20px',
              display: 'block',
              height: 56,
              width: customLogoUrl && !logoLoadFailed ? 'auto' : 260,
              maxWidth: 260,
              objectFit: 'contain',
              borderRadius: customLogoUrl && !logoLoadFailed ? 8 : undefined,
            }}
          />
          <div className="space10" />
        </Col>
        <Title level={1}>{translate(AUTH_TITLE)}</Title>

        <Divider />
        <div className="site-layout-content">{authContent}</div>
      </Content>
    </AuthLayout>
  );
};

export default AuthModule;
