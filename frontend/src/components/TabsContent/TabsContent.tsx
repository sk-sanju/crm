import { useEffect, useMemo, useState } from 'react';
import { Grid, Menu, Row, Col } from 'antd';

export default function TabsContent({ content = [], defaultActiveKey, pageTitle }: any) {
  const screens = Grid.useBreakpoint();
  const isStacked = screens.md === false;
  const normalizedItems = useMemo(
    () =>
      content.map((item: any, index: number) => ({
        key: item.key ? item.key : `${index}_${String(item.label).replace(/ /g, '_')}`,
        label: item.label,
        icon: item.icon,
        children: item.children,
      })),
    [content]
  );

  const initialKey =
    (defaultActiveKey &&
      normalizedItems.some((item: any) => item.key === defaultActiveKey) &&
      defaultActiveKey) ||
    normalizedItems[0]?.key ||
    '';

  const [activeKey, setActiveKey] = useState<string>(initialKey);

  useEffect(() => {
    if (defaultActiveKey && normalizedItems.some((item: any) => item.key === defaultActiveKey)) {
      setActiveKey(defaultActiveKey);
    }
  }, [defaultActiveKey, normalizedItems]);

  const activeItem =
    normalizedItems.find((item: any) => item.key === activeKey) || normalizedItems[0];

  return (
    <Row gutter={[20, 20]} align="top">
      <Col xs={{ span: 24, order: 2 }} md={{ span: 17, order: 1 }} lg={{ span: 18, order: 1 }}>
        <div className="whiteBox shadow layoutPadding" style={{ minHeight: isStacked ? 'auto' : '480px' }}>
          {activeItem?.children}
        </div>
      </Col>
      <Col xs={{ span: 24, order: 1 }} md={{ span: 7, order: 2 }} lg={{ span: 6, order: 2 }}>
        <div
          className="whiteBox shadow"
          style={{
            minHeight: 'auto',
            marginBottom: isStacked ? '12px' : '20px',
            padding: isStacked ? '12px 16px' : '18px 20px',
            textAlign: 'center',
          }}
        >
          <h2 style={{ color: '#22075e', margin: 0, fontSize: isStacked ? 18 : undefined }}>{pageTitle}</h2>
        </div>
        <div className="whiteBox shadow" style={{ minHeight: 'auto', padding: isStacked ? '4px 8px' : '8px' }}>
          <Menu
            mode={isStacked ? 'horizontal' : 'inline'}
            selectedKeys={activeItem ? [activeItem.key] : []}
            onClick={({ key }) => setActiveKey(key)}
            style={{ borderInlineEnd: 'none', paddingBottom: 0, borderBottom: isStacked ? 'none' : undefined }}
            items={normalizedItems.map((item: any) => ({
              key: item.key,
              icon: item.icon,
              label: item.label,
            }))}
          />
        </div>
      </Col>
    </Row>
  );
}
