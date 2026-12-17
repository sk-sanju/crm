import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Dropdown, Layout, Badge, Button } from 'antd';

// import Notifications from '@/components/Notification';

import { LogoutOutlined, ToolOutlined, UserOutlined } from '@ant-design/icons';

import { selectCurrentAdmin } from '@/redux/auth/selectors';

import { FILE_BASE_URL } from '@/config/serverApiConfig';

import useLanguage from '@/locale/useLanguage';

export default function HeaderContent({ leftContent = null }: { leftContent?: React.ReactNode } = {}) {
  const currentAdmin: any = useSelector(selectCurrentAdmin);
  const { Header } = Layout;

  const translate = useLanguage();

  const ProfileDropdown = (_props?: any) => {
    const navigate = useNavigate();
    return (
      <div className="profileDropdown" onClick={() => navigate('/profile')}>
        <Avatar
          size="large"
          className="last"
          src={
            currentAdmin?.photo
              ? /^https?:\/\//i.test(currentAdmin.photo)
                ? currentAdmin.photo
                : FILE_BASE_URL + currentAdmin.photo
              : undefined
          }
          style={{
            color: '#f56a00',
            backgroundColor: currentAdmin?.photo ? 'none' : '#fde3cf',
            boxShadow: 'rgba(150, 190, 238, 0.35) 0px 0px 6px 1px',
          }}
        >
          {currentAdmin?.name?.charAt(0)?.toUpperCase()}
        </Avatar>
        <div className="profileDropdownInfo">
          <p>
            {currentAdmin?.name} {currentAdmin?.surname}
          </p>
          <p>{currentAdmin?.email}</p>
        </div>
      </div>
    );
  };

  const DropdownMenu = ({ text }: any) => {
    return <span style={{}}>{text}</span>;
  };

  const items = [
    {
      label: <ProfileDropdown className="headerDropDownMenu" />,
      key: 'ProfileDropdown',
    },
    {
      type: 'divider',
    },
    {
      icon: <UserOutlined />,
      key: 'settingProfile',
      label: (
        <Link to={'/profile'}>
          <DropdownMenu text={translate('profile_settings')} />
        </Link>
      ),
    },
    {
      icon: <ToolOutlined />,
      key: 'settingApp',
      label: <Link to={'/settings'}>{translate('app_settings')}</Link>,
    },

    {
      type: 'divider',
    },

    {
      icon: <LogoutOutlined />,
      key: 'logout',
      label: <Link to={'/logout'}>{translate('logout')}</Link>,
    },
  ];

  return (
    <Header
      style={{
        height: 64,
        lineHeight: '64px',
        padding: leftContent ? '0 14px' : '0 32px',
        background: '#ffffff',
        borderBottom: '1px solid #edf0f5',
        display: 'flex',
        alignItems: 'center',
        justifyContent: leftContent ? 'space-between' : 'flex-end',
        gap: 12,
        position: 'sticky',
        top: 0,
        zIndex: 90,
      }}
    >
      {leftContent}
      <Dropdown
        menu={{
          items: items as any,
        }}
        trigger={['click']}
        placement="bottomRight"
      >
        <Avatar
          className="last"
          src={
            currentAdmin?.photo
              ? /^https?:\/\//i.test(currentAdmin.photo)
                ? currentAdmin.photo
                : FILE_BASE_URL + currentAdmin.photo
              : undefined
          }
          style={{
            color: '#f56a00',
            backgroundColor: currentAdmin?.photo ? 'none' : '#fde3cf',
            boxShadow: 'rgba(150, 190, 238, 0.35) 0px 0px 10px 2px',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          size="large"
        >
          {currentAdmin?.name?.charAt(0)?.toUpperCase()}
        </Avatar>
      </Dropdown>
    </Header>
  );
}
