import { ErpLayout } from '@/layout';
import ErpPanel from '@/modules/ErpPanelModule';
import useLanguage from '@/locale/useLanguage';
import { RetweetOutlined } from '@ant-design/icons';

export default function QuoteDataTableModule({ config }: any) {
  const translate = useLanguage();
  return (
    <ErpLayout>
      <ErpPanel
        config={config}
        extra={[
          {
            label: translate('Convert to Invoice'),
            key: 'convertToInvoice',
            icon: <RetweetOutlined />,
          },
        ]}
      ></ErpPanel>
    </ErpLayout>
  );
}
