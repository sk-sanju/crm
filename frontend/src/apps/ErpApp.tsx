import { useLayoutEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';

import { Layout } from 'antd';

import Navigation, { MobileSidebar } from '@/apps/Navigation/NavigationContainer';

import HeaderContent from '@/apps/Header/HeaderContainer';
import PageLoader from '@/components/PageLoader';

import { settingsAction } from '@/redux/settings/actions';

import { selectSettings } from '@/redux/settings/selectors';

import AppRouter from '@/router/AppRouter';

import useResponsive from '@/hooks/useResponsive';

export default function ErpCrmApp() {
  const { Content } = Layout;

  const { isMobile }: any = useResponsive();
  const location = useLocation();
  const isPosView = location.pathname.startsWith('/pos');

  const dispatch: any = useDispatch();

  useLayoutEffect(() => {
    dispatch(settingsAction.list({ entity: 'setting' }));
  }, []);

  const { isSuccess: settingIsloaded }: any = useSelector(selectSettings);

  if (settingIsloaded)
    return (
      <Layout hasSider={!isMobile} style={{ minHeight: '100vh' }}>
        {!isMobile && <Navigation />}

        <Layout style={{ minWidth: 0, flex: 1 }}>
          <HeaderContent leftContent={isMobile ? <MobileSidebar /> : null} />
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
                    padding: isMobile ? '16px' : '24px 32px',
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
