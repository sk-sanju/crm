import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Drawer, Layout, Menu } from 'antd';

import { useAppContext } from '@/context/appContext';

import useLanguage from '@/locale/useLanguage';
import { useSelector } from 'react-redux';
import { selectCompanySettings } from '@/redux/settings/selectors';
import {
  getCachedCompanyLogoRaw,
  getCachedCompanyName,
  resolveCompanyDisplayName,
  resolveCustomCompanyLogoUrl,
  resolveCustomCompanyName,
  setCachedCompanyLogoRaw,
  setCachedCompanyName,
  syncBrowserFavicon,
  syncDocumentTitle,
} from '@/utils/companyBranding';
import logoIcon from '@/style/images/logo-icon.svg';
import logoText from '@/style/images/logo-text.svg';

import useResponsive from '@/hooks/useResponsive';

import {
  SettingOutlined,
  CustomerServiceOutlined,
  ContainerOutlined,
  FileSyncOutlined,
  DashboardOutlined,
  TagOutlined,
  TagsOutlined,
  UserOutlined,
  CreditCardOutlined,
  MenuOutlined,
  FileOutlined,
  FilterOutlined,
  WalletOutlined,
  ReconciliationOutlined,
  ProductOutlined,
  TeamOutlined,
  UserSwitchOutlined,
  DatabaseOutlined,
  ShoppingOutlined,
  CoffeeOutlined,
  PieChartOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';

const { Sider } = Layout;

export default function Navigation() {
  const { isCompactNav } = useResponsive();

  return isCompactNav ? <MobileSidebar /> : <Sidebar collapsible={false} />;
}

export { MobileSidebar };

function Sidebar({ collapsible, isMobile = false, onNavigate }: any) {
  let location = useLocation();

  const { state: stateApp, appContextAction } = useAppContext();
  const { isNavMenuClose } = stateApp;
  const { navMenu } = appContextAction;
  const [showLogoApp, setLogoApp]: any = useState(isNavMenuClose);
  const [currentPath, setCurrentPath]: any = useState(location.pathname.slice(1));
  const [openKeys, setOpenKeys] = useState<string[]>(() =>
    location.pathname.startsWith('/customer') ? ['customer'] : []
  );

  const companySettings = useSelector(selectCompanySettings) || {};
  const rawCompanyLogo =
    companySettings.company_logo !== undefined
      ? companySettings.company_logo
      : getCachedCompanyLogoRaw();
  const customLogoUrl = resolveCustomCompanyLogoUrl(rawCompanyLogo);
  const rawCompanyName =
    companySettings.company_name !== undefined
      ? companySettings.company_name
      : getCachedCompanyName();
  const customCompanyName = resolveCustomCompanyName(rawCompanyName);
  const companyName = resolveCompanyDisplayName(rawCompanyName);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  const translate = useLanguage();
  const navigate = useNavigate();

  useEffect(() => {
    setLogoLoadFailed(false);
    if (companySettings.company_logo !== undefined) {
      setCachedCompanyLogoRaw(companySettings.company_logo);
    }
    syncBrowserFavicon(customLogoUrl);
  }, [customLogoUrl, companySettings.company_logo]);

  useEffect(() => {
    if (companySettings.company_name !== undefined) {
      setCachedCompanyName(companySettings.company_name);
    }
    syncDocumentTitle(companyName);
  }, [companyName, companySettings.company_name]);

  const items = [
    {
      key: 'dashboard',
      icon: <DashboardOutlined />,
      label: <Link to={'/dashboard'}>{translate('dashboard')}</Link>,
    },
    {
      key: 'lead',
      icon: <UserSwitchOutlined />,
      label: <Link to={'/lead'}>{translate('leads')}</Link>,
    },
    {
      key: 'customer',
      icon: <CustomerServiceOutlined />,
      label: translate('customers'),
      children: [
        {
          key: 'customer/retail',
          label: <Link to={'/customer/retail'}>{translate('retail_customer')}</Link>,
        },
        {
          key: 'customer/wholesale',
          label: <Link to={'/customer/wholesale'}>{translate('wholesale_customer')}</Link>,
        },
      ],
    },
    {
      key: 'salesorder',
      icon: <ShoppingOutlined />,
      label: <Link to={'/salesorder'}>{translate('sales_orders')}</Link>,
    },
    {
      key: 'invoice',
      icon: <ContainerOutlined />,
      label: <Link to={'/invoice'}>{translate('invoices')}</Link>,
    },
    {
      key: 'payment',
      icon: <CreditCardOutlined />,
      label: <Link to={'/payment'}>{translate('payments')}</Link>,
    },
    {
      key: 'paymentMode',
      label: <Link to={'/payment/mode'}>{translate('payments_mode')}</Link>,
      icon: <WalletOutlined />,
    },
    {
      key: 'product',
      icon: <ProductOutlined />,
      label: <Link to={'/product'}>{translate('products')}</Link>,
    },
    {
      key: 'productcategory',
      label: <Link to={'/productcategory'}>{translate('products_category')}</Link>,
      icon: <TeamOutlined />,
    },
    {
      key: 'inventorystock',
      label: <Link to={'/inventorystock'}>{translate('inventory_stock')}</Link>,
      icon: <DatabaseOutlined />,
    },
    {
      key: 'pos',
      icon: <CoffeeOutlined />,
      label: <Link to={'/pos'}>{translate('pos')}</Link>,
    },
    {
      key: 'quote',
      icon: <FileOutlined />,
      label: <Link to={'/quote'}>{translate('quotes')}</Link>,
    },
    {
      key: 'generalSettings',
      label: <Link to={'/settings'}>{translate('settings')}</Link>,
      icon: <SettingOutlined />,
    },
    {
      key: 'support',
      label: <Link to={'/support'}>{translate('support')}</Link>,
      icon: <QuestionCircleOutlined />,
    },
    {
      key: 'about',
      label: <Link to={'/about'}>{translate('about')}</Link>,
      icon: <ReconciliationOutlined />,
    },
  ];

  useEffect(() => {
    if (location) {
      if (currentPath !== location.pathname) {
        if (location.pathname === '/') {
          setCurrentPath('dashboard');
        } else setCurrentPath(location.pathname.slice(1));
      }
      if (location.pathname.startsWith('/customer')) {
        setOpenKeys((prev) => (prev.includes('customer') ? prev : [...prev, 'customer']));
      }
    }
  }, [location, currentPath]);

  useEffect(() => {
    if (isNavMenuClose) {
      setLogoApp(isNavMenuClose);
    }
    const timer = setTimeout(() => {
      if (!isNavMenuClose) {
        setLogoApp(isNavMenuClose);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [isNavMenuClose]);
  const onCollapse = () => {
    navMenu.collapse();
  };

  return (
    <Sider
      collapsible={collapsible}
      collapsed={collapsible ? isNavMenuClose : collapsible}
      onCollapse={onCollapse}
      className="navigation"
      width={256}
      style={{
        overflow: 'auto',
        height: isMobile ? '100%' : '100vh',
        position: isMobile ? 'relative' : 'sticky',
        top: 0,
        flexShrink: 0,
      }}
      theme={'light'}
    >
      <div
        className="logo"
        onClick={() => navigate('/')}
        style={{
          cursor: 'pointer',
          alignItems: 'center',
        }}
      >
        <img
          src={customLogoUrl && !logoLoadFailed ? customLogoUrl : logoIcon}
          alt={companyName}
          onError={() => {
            if (customLogoUrl) setLogoLoadFailed(true);
          }}
          style={{
            height: '36px',
            width: customLogoUrl && !logoLoadFailed ? 'auto' : '36px',
            maxWidth: showLogoApp ? '36px' : '96px',
            objectFit: 'contain',
            borderRadius: customLogoUrl && !logoLoadFailed ? '6px' : undefined,
            flexShrink: 0,
          }}
        />

        {!showLogoApp &&
          (customCompanyName ? (
            <span
              title={customCompanyName}
              style={{
                color: '#0A143C',
                fontSize: 15,
                fontWeight: 800,
                lineHeight: 1.2,
                letterSpacing: '0.02em',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                wordBreak: 'break-word',
                flex: 1,
                minWidth: 0,
              }}
            >
              {customCompanyName}
            </span>
          ) : (
            <img
              src={logoText}
              alt={companyName}
              style={{
                height: '30px',
                width: 'auto',
                maxWidth: 'calc(100% - 48px)',
                objectFit: 'contain',
              }}
            />
          ))}
      </div>
      <Menu
        items={items}
        mode="inline"
        theme={'light'}
        selectedKeys={[currentPath]}
        openKeys={showLogoApp ? undefined : openKeys}
        onOpenChange={(keys) => setOpenKeys(keys)}
        onClick={() => onNavigate?.()}
        style={{
          width: '100%',
          borderInlineEnd: 'none',
        }}
      />
    </Sider>
  );
}

function MobileSidebar() {
  const [visible, setVisible] = useState(false);
  const location = useLocation();
  const showDrawer = () => {
    setVisible(true);
  };
  const onClose = () => {
    setVisible(false);
  };

  useEffect(() => {
    setVisible(false);
  }, [location.pathname]);

  return (
    <>
      <Button
        type="text"
        size="large"
        aria-label="Open navigation menu"
        onClick={showDrawer}
        className="mobile-sidebar-btn"
      >
        <MenuOutlined style={{ fontSize: 18 }} />
      </Button>
      <Drawer
        width={260}
        placement={'left'}
        closable={false}
        onClose={onClose}
        open={visible}
        styles={{ body: { padding: 0 }, wrapper: { maxWidth: '85vw' } }}
      >
        <Sidebar collapsible={false} isMobile={true} onNavigate={onClose} />
      </Drawer>
    </>
  );
}
