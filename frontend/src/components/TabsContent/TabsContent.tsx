import { useEffect, useMemo, useState } from 'react';
import { Menu, Row, Col } from 'antd';

export default function TabsContent({ content = [], defaultActiveKey, pageTitle }: any) {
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
    <Row gutter={[24, 24]} align="top">
      <Col xs={24} sm={24} md={17} lg={18}>
        <div className="whiteBox shadow layoutPadding" style={{ minHeight: '480px' }}>
          {activeItem?.children}
        </div>
      </Col>
      <Col xs={24} sm={24} md={7} lg={6}>
        <div
          className="whiteBox shadow"
          style={{
            minHeight: 'auto',
            marginBottom: '20px',
            padding: '18px 20px',
            textAlign: 'center',
          }}
        >
          <h2 style={{ color: '#22075e', margin: 0 }}>{pageTitle}</h2>
        </div>
        <div className="whiteBox shadow" style={{ minHeight: 'auto', padding: '8px' }}>
          <Menu
            mode="inline"
            selectedKeys={activeItem ? [activeItem.key] : []}
            onClick={({ key }) => setActiveKey(key)}
            style={{ borderInlineEnd: 'none', paddingBottom: 0 }}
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
