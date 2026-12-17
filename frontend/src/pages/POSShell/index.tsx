import React, { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Spin, Tabs } from 'antd';
import { BarChartOutlined, FireOutlined, ShoppingCartOutlined, TableOutlined } from '@ant-design/icons';
import { request } from '@/request';
import useResponsive from '@/hooks/useResponsive';

// /pos resolves the single POS (creating it on first use) and redirects to it.
export const POSEntry: React.FC = () => {
  const [posId, setPosId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await request.get({ entity: '/pos/list' });
        if (list.success === false) {
          if (!cancelled) setFailed(true);
          return;
        }
        let first = (list.result as any[])?.[0];
        if (!first) {
          const created = await request.post({
            entity: '/pos/create',
            jsonData: { name: 'POS', type: 'retail' },
          });
          first = created.result;
        }
        if (cancelled) return;
        if (first?._id) setPosId(first._id);
        else setFailed(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (posId) return <Navigate to={`/pos/${posId}`} replace />;
  if (failed) return <div style={{ padding: 24 }}>Unable to load the POS.</div>;
  return (
    <div style={{ padding: 48, textAlign: 'center' }}>
      <Spin size="large" />
    </div>
  );
};

const POSShell: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isMobile } = useResponsive();

  const tabLabel = (icon: React.ReactNode, text: string) => (
    <span
      style={{
        fontSize: isMobile ? 14 : 15,
        padding: isMobile ? '0 2px' : '0 4px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        whiteSpace: 'nowrap',
      }}
    >
      {icon}
      <span>{text}</span>
    </span>
  );

  const active = ['kds', 'tables', 'reports'].find((k) => pathname.endsWith(`/${k}`)) || 'open';
  const go = (key: string) => navigate(key === 'open' ? `/pos/${id}` : `/pos/${id}/${key}`);

  return (
    <div
      style={{
        height: isMobile ? 'auto' : 'calc(100vh - 64px)',
        minHeight: 'calc(100dvh - 64px)',
        display: 'flex',
        flexDirection: 'column',
        overflow: isMobile ? 'visible' : 'hidden',
      }}
    >
      <Tabs
        activeKey={active}
        onChange={go}
        size={isMobile ? 'middle' : 'large'}
        tabBarStyle={{
          margin: 0,
          padding: isMobile ? '0 12px' : '0 16px',
          height: 46,
          background: '#fff',
          borderBottom: '1px solid #e5e9f2',
          flexShrink: 0,
        }}
        items={[
          { key: 'open', label: tabLabel(<ShoppingCartOutlined />, 'Open') },
          { key: 'kds', label: tabLabel(<FireOutlined />, 'Production') },
          { key: 'tables', label: tabLabel(<TableOutlined />, 'Tables') },
          { key: 'reports', label: tabLabel(<BarChartOutlined />, 'Reports') },
        ]}
      />
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: isMobile ? 'visible' : 'auto',
        }}
      >
        <Outlet />
      </div>
    </div>
  );
};

export default POSShell;
