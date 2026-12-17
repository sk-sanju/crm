import { Button, Grid, Space, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';

const { Title } = Typography;

export interface PageHeaderProps {
  onBack?: () => void;
  backIcon?: React.ReactNode;
  title?: React.ReactNode | string;
  ghost?: boolean;
  tags?: React.ReactNode;
  extra?: React.ReactNode[];
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

/**
 * antd-native replacement for @ant-design/pro-layout's PageHeader.
 * Renders a back button + title + tags on the left and extra actions on the right.
 */
export default function PageHeader({
  onBack,
  backIcon,
  title,
  ghost = false,
  tags,
  extra = [],
  style,
  children,
}: PageHeaderProps) {
  const screens = Grid.useBreakpoint();
  const isNarrow = screens.sm === false;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        ...style,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, minWidth: 0 }}>
          {onBack && (
            <Button
              onClick={onBack}
              icon={backIcon || <ArrowLeftOutlined />}
              size="small"
              ghost={ghost}
            />
          )}
          {title && (
            <Title
              level={isNarrow ? 4 : 3}
              style={{ margin: 0, wordBreak: 'break-word' }}
            >
              {title}
            </Title>
          )}
          {tags && (
            <div style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              {tags}
            </div>
          )}
        </div>
        <Space wrap size={[8, 8]} style={isNarrow ? { width: '100%' } : undefined}>
          {extra}
        </Space>
      </div>
      {children && <div>{children}</div>}
    </div>
  );
}
