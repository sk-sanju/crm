import { lazy, Suspense, useEffect, useState } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { bootstrapSession } from '@/redux/auth/actions';
import { selectAuth } from '@/redux/auth/selectors';
import { AppContextProvider } from '@/context/appContext';
import PageLoader from '@/components/PageLoader';
import AuthRouter from '@/router/AuthRouter';
import Localization from '@/locale/Localization';
import { Alert, Button } from 'antd';
import { request } from '@/request';
import {
  resolveCustomCompanyLogoUrl,
  setCachedCompanyLogoRaw,
  setCachedCompanyName,
  syncBrowserFavicon,
  syncDocumentTitle,
} from '@/utils/companyBranding';

const ErpApp = lazy(() => import('./ErpApp'));

const DefaultApp = () => (
  <Localization>
    <AppContextProvider>
      <Suspense fallback={<PageLoader />}>
        <ErpApp />
      </Suspense>
    </AppContextProvider>
  </Localization>
);

export default function XenoOs() {
  const { isLoggedIn }: any = useSelector(selectAuth);
  const navigate = useNavigate();
  const dispatch: any = useDispatch();
  const [installChecked, setInstallChecked]: any = useState(false);
  const [setupError, setSetupError]: any = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await request.setupStatus();
        if (cancelled) return;

        if (!res || !res.success) {
          setInstallChecked(true);
          setSetupError({
            type: 'unreachable',
            message: res?.message || 'Unable to reach the backend setup API. Make sure the backend server is running.',
          });
          return;
        }

        const result =
          (res.result as
            | {
                installed?: boolean;
                configured?: boolean;
                connected?: boolean;
                connectionError?: string;
                companyLogo?: string | null;
                companyName?: string | null;
              }
            | undefined) ?? {};
        const installed = !!result.installed;
        const configured = result.configured;
        const connected = result.connected;

        if (installed) {
          setCachedCompanyLogoRaw(result.companyLogo ?? null);
          setCachedCompanyName(result.companyName ?? null);
          syncBrowserFavicon(resolveCustomCompanyLogoUrl(result.companyLogo ?? null));
          syncDocumentTitle(result.companyName ?? null);
          await dispatch(bootstrapSession());
          if (cancelled) return;
        }

        setInstallChecked(true);

        if (installed) {
          return;
        }

        if (!configured) {
          setSetupError({
            type: 'not_configured',
            message: result.connectionError || 'DATABASE_URL environment variable is not set.',
          });
          return;
        }

        if (!connected) {
          setSetupError({
            type: 'not_connected',
            message: result.connectionError || 'Cannot connect to PostgreSQL.',
          });
          return;
        }

        navigate('/setup', { replace: true });
      } catch {
        if (cancelled) return;
        setInstallChecked(true);
        setSetupError({
          type: 'unreachable',
          message: 'Unable to reach the backend setup API. Make sure the backend server is running.',
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  if (!installChecked) {
    return <PageLoader />;
  }

  if (setupError) {
    return (
      <div style={{ padding: 40, maxWidth: 560, margin: '0 auto', textAlign: 'center' }}>
        <Alert
          type="error"
          message={setupError.type === 'unreachable' ? 'Backend unreachable' : 'Setup not ready'}
          description={setupError.message}
          showIcon
        />
        {(setupError.type === 'not_configured' || setupError.type === 'not_connected') && (
          <Button type="primary" onClick={() => window.location.reload()} style={{ marginTop: 16 }}>
            Retry
          </Button>
        )}
      </div>
    );
  }

  if (!isLoggedIn)
    return (
      <Localization>
        <AuthRouter />
      </Localization>
    );
  else {
    return <DefaultApp />;
  }
}
