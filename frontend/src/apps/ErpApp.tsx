import { useEffect, useLayoutEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';

import { Layout } from 'antd';

import Navigation, { MobileSidebar } from '@/apps/Navigation/NavigationContainer';

import HeaderContent from '@/apps/Header/HeaderContainer';
import PageLoader from '@/components/PageLoader';

import { settingsAction } from '@/redux/settings/actions';

import { selectCompanySettings, selectSettings } from '@/redux/settings/selectors';
import {
  resolveCustomCompanyLogoUrl,
  setCachedCompanyLogoRaw,
  setCachedCompanyName,
  syncBrowserFavicon,
  syncDocumentTitle,
} from '@/utils/companyBranding';

import AppRouter from '@/router/AppRouter';

import useResponsive from '@/hooks/useResponsive';

export default function ErpCrmApp() {
  const { Content } = Layout;

  const { isMobile, isCompactNav } = useResponsive();
  const location = useLocation();
  const isPosView = location.pathname.startsWith('/pos');

  const dispatch: any = useDispatch();

  useLayoutEffect(() => {
    dispatch(settingsAction.list({ entity: 'setting' }));
  }, []);

  const { isSuccess: settingIsloaded }: any = useSelector(selectSettings);
  const companySettings = useSelector(selectCompanySettings) || {};

  useEffect(() => {
    if (!settingIsloaded) return;
    if (companySettings.company_logo !== undefined) {
      setCachedCompanyLogoRaw(companySettings.company_logo);
      syncBrowserFavicon(resolveCustomCompanyLogoUrl(companySettings.company_logo));
    }
    if (companySettings.company_name !== undefined) {
      setCachedCompanyName(companySettings.company_name);
      syncDocumentTitle(companySettings.company_name);
    }
  }, [settingIsloaded, companySettings.company_logo, companySettings.company_name]);

  if (settingIsloaded)
    return (
      <Layout hasSider={!isCompactNav} style={{ minHeight: '100vh', overflowX: 'clip' }}>
        {!isCompactNav && <Navigation />}

        <Layout style={{ minWidth: 0, flex: 1 }}>
          <HeaderContent leftContent={isCompactNav ? <MobileSidebar /> : null} />
          <Content
            style={
              isPosView
                ? {
                    width: '100%',
                    maxWidth: '100%',
                    margin: 0,
                    padding: 0,
                  }
                : {
                    width: '100%',
                    maxWidth: 1440,
                    margin: '0 auto',
                    padding: isMobile ? '12px' : isCompactNav ? '18px 20px' : '24px 32px',
                  }
            }
          >
            <AppRouter />
          </Content>
        </Layout>
      </Layout>
    );
  else return <PageLoader />;
}
