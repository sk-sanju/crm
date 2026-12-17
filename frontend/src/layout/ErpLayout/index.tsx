import { ErpContextProvider } from '@/context/erp';

import { Layout } from 'antd';
import { useSelector } from 'react-redux';

const { Content } = Layout;

export default function ErpLayout({ children }: any) {
  return (
    <ErpContextProvider>
      <Content
        className="whiteBox shadow layoutPadding"
        style={{
          margin: 0,
          width: '100%',
          maxWidth: '100%',
          minHeight: '600px',
          display: 'flow-root',
        }}
      >
        {children}
      </Content>
    </ErpContextProvider>
  );
}
