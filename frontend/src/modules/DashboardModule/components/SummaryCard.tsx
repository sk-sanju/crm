import { Tag, Divider, Row, Col, Spin, Tooltip } from 'antd';
import { useMoney } from '@/settings';
import { selectMoneyFormat } from '@/redux/settings/selectors';
import { useSelector } from 'react-redux';

export default function AnalyticSummaryCard({ title, tagColor, data, prefix, isLoading = false }: any) {
  const { moneyFormatter } = useMoney();
  const money_format_settings: any = useSelector(selectMoneyFormat);
  return (
    <Col
      className="gutter-row"
      xs={{ span: 24 }}
      sm={{ span: 12 }}
      md={{ span: 12 }}
      lg={{ span: 6 }}
    >
      <div
        className="whiteBox shadow"
        style={{
          color: '#595959',
          fontSize: 13,
          minHeight: '106px',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          className="pad15 strong"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <h3
            style={{
              color: '#22075e',
              fontSize: 'large',
              margin: '4px 0',
              textTransform: 'capitalize',
            }}
          >
            {title}
          </h3>
        </div>
        <Divider style={{ padding: 0, margin: 0 }} />
        <div className="pad15" style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
          <Row gutter={[12, 8]} align="middle" justify="space-between" style={{ width: '100%' }}>
            <Col
              className="gutter-row"
              flex="1 1 90px"
              style={{
                textAlign: 'left',
                paddingRight: 8,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {prefix}
            </Col>
            <Col
              className="gutter-row"
              flex="0 1 auto"
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                maxWidth: '100%',
              }}
            >
              {isLoading ? (
                <Spin />
              ) : (
                <Tooltip title={data}>
                  <Tag
                    color={tagColor}
                    style={{
                      margin: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      maxWidth: '100%',
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                      direction: 'ltr',
                    }}
                  >
                    {data
                      ? moneyFormatter({
                          amount: data,
                          currency_code: money_format_settings?.default_currency_code,
                        })
                      : moneyFormatter({
                          amount: 0,
                          currency_code: money_format_settings?.default_currency_code,
                        })}
                  </Tag>
                </Tooltip>
              )}
            </Col>
          </Row>
        </div>
      </div>
    </Col>
  );
}
