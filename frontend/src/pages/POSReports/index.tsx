import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  Col,
  Empty,
  Row,
  Segmented,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Typography,
  notification,
} from 'antd';
import {
  ArrowLeftOutlined,
  ReloadOutlined,
  RiseOutlined,
  ShoppingOutlined,
  TrophyOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { DatePicker } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PosAnalytics } from '@/pages/POS/types';
import { posApi } from '@/pages/POS/posApi';
import { useSelector } from 'react-redux';
import { selectMoneyFormat } from '@/redux/settings/selectors';
import { formatMoney, resolvePosCurrency } from '@/pages/POS/utils';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

type RangeKey = 'today' | 'week' | 'month' | 'custom';

const PAYMENT_COLORS: Record<string, string> = {
  cash: '#52c41a',
  card: '#165DFF',
  mobile: '#722ed1',
  other: '#fa8c16',
};

const ORDER_TYPE_COLORS: Record<string, string> = {
  dine_in: '#165DFF',
  takeaway: '#fa8c16',
  delivery: '#722ed1',
};

function rangeToDates(key: RangeKey, custom: [Dayjs, Dayjs] | null): { from?: string; to?: string } {
  const now = dayjs();
  if (key === 'today') return { from: now.startOf('day').toISOString(), to: now.endOf('day').toISOString() };
  if (key === 'week') return { from: now.subtract(6, 'day').startOf('day').toISOString(), to: now.endOf('day').toISOString() };
  if (key === 'month') return { from: now.startOf('month').toISOString(), to: now.endOf('day').toISOString() };
  if (custom) return { from: custom[0].startOf('day').toISOString(), to: custom[1].endOf('day').toISOString() };
  return {};
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  mobile: 'UPI / Mobile',
  other: 'Other',
};

const POSReports: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [rangeKey, setRangeKey] = useState<RangeKey>('today');
  const [customRange, setCustomRange] = useState<[Dayjs, Dayjs] | null>([dayjs().subtract(6, 'day'), dayjs()]);
  const [analytics, setAnalytics] = useState<PosAnalytics | null>(null);
  const moneyFormat = useSelector(selectMoneyFormat);
  const [posCurrency, setPosCurrency] = useState<string | undefined>();
  const currency = resolvePosCurrency(posCurrency, moneyFormat);
  const [loading, setLoading] = useState(true);

  const fetchAnalytics = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { from, to } = rangeToDates(rangeKey, customRange);
      const data = await posApi.getAnalytics(id, from, to);
      setAnalytics(data);
    } catch (error) {
      notification.error({ message: 'Failed to load analytics', description: (error as Error).message });
    } finally {
      setLoading(false);
    }
  }, [id, rangeKey, customRange]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  useEffect(() => {
    if (!id) return;
    posApi
      .getMenu(id)
      .then((data) => setPosCurrency(data.pos?.config?.currency))
      .catch(() => undefined);
  }, [id]);

  const hourlyData = useMemo(
    () =>
      (analytics?.hourly || [])
        .filter((entry) => entry.orders > 0)
        .map((entry) => ({
          hour: `${String(entry.hour).padStart(2, '0')}:00`,
          orders: entry.orders,
        })),
    [analytics]
  );

  const paymentData = useMemo(
    () =>
      Object.entries(analytics?.byPayment || {})
        .filter(([, value]) => Number(value) > 0)
        .map(([key, value]) => ({
          name: PAYMENT_LABELS[key] || key,
          key,
          value: Number(value),
        })),
    [analytics]
  );

  const orderTypeData = useMemo(
    () =>
      Object.entries(analytics?.byOrderType || {})
        .filter(([, value]) => Number(value) > 0)
        .map(([key, value]) => ({
          name: key === 'dine_in' ? 'Dine-in' : key === 'takeaway' ? 'Takeaway' : key === 'delivery' ? 'Delivery' : key,
          value: Number(value),
          key,
        })),
    [analytics]
  );

  return (
    <div style={{ padding: '16px 16px 24px', minHeight: '100%', background: '#f5f7fb' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(`/pos/${id}`)}>
            POS Counter
          </Button>
          <Title level={3} style={{ margin: 0 }}>
            Sales Reports
          </Title>
        </Space>
        <Space wrap>
          <Segmented
            value={rangeKey}
            onChange={(value) => setRangeKey(value as RangeKey)}
            options={[
              { label: 'Today', value: 'today' },
              { label: 'Last 7 days', value: 'week' },
              { label: 'This month', value: 'month' },
              { label: 'Custom', value: 'custom' },
            ]}
          />
          {rangeKey === 'custom' && (
            <RangePicker
              value={customRange}
              onChange={(dates) => {
                if (dates && dates[0] && dates[1]) setCustomRange([dates[0], dates[1]]);
              }}
            />
          )}
          <Button icon={<ReloadOutlined />} onClick={fetchAnalytics}>
            Refresh
          </Button>
        </Space>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}>
          <Spin size="large" tip="Crunching numbers…" />
        </div>
      ) : !analytics ? (
        <Empty description="No analytics available" />
      ) : (
        <>
          <Row gutter={[16, 16]}>
            <Col xs={12} md={6}>
              <Card style={{ borderRadius: 12 }}>
                <Statistic
                  title="Total sales"
                  value={analytics.totalSales}
                  prefix={<WalletOutlined />}
                  formatter={(value) => formatMoney(Number(value), currency)}
                />
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card style={{ borderRadius: 12 }}>
                <Statistic title="Orders" value={analytics.orderCount} prefix={<ShoppingOutlined />} />
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card style={{ borderRadius: 12 }}>
                <Statistic
                  title="Average bill"
                  value={analytics.averageTicket}
                  prefix={<RiseOutlined />}
                  formatter={(value) => formatMoney(Number(value), currency)}
                />
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card style={{ borderRadius: 12 }}>
                <Statistic
                  title="Tips & discounts"
                  value={analytics.totalTips}
                  suffix={`/ -${formatMoney(analytics.totalDiscounts, currency)}`}
                  formatter={(value) => formatMoney(Number(value), currency)}
                />
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} lg={14}>
              <Card title="Orders by hour" style={{ borderRadius: 12 }}>
                {hourlyData.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No orders in this period" />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={hourlyData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="hour" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <ChartTooltip />
                      <Bar dataKey="orders" fill="#165DFF" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </Card>
            </Col>
            <Col xs={24} lg={10}>
              <Card title="Payment mix" style={{ borderRadius: 12 }}>
                {paymentData.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No payments in this period" />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie data={paymentData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={2}>
                        {paymentData.map((entry) => (
                          <Cell key={entry.key} fill={PAYMENT_COLORS[entry.key] || '#8c8c8c'} />
                        ))}
                      </Pie>
                      <Legend />
                      <ChartTooltip formatter={(value) => formatMoney(Number(value), currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} lg={10}>
              <Card title="Order types" style={{ borderRadius: 12 }}>
                {orderTypeData.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No orders" />
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={orderTypeData} dataKey="value" nameKey="name" outerRadius={90} label>
                        {orderTypeData.map((entry) => (
                          <Cell key={entry.key} fill={ORDER_TYPE_COLORS[entry.key] || '#8c8c8c'} />
                        ))}
                      </Pie>
                      <Legend />
                      <ChartTooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </Card>
            </Col>
            <Col xs={24} lg={14}>
              <Card
                title={
                  <Space>
                    <TrophyOutlined style={{ color: '#d4b106' }} /> Top sellers
                  </Space>
                }
                style={{ borderRadius: 12 }}
              >
                <Table
                  size="small"
                  rowKey="name"
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                  dataSource={analytics.topItems}
                  locale={{ emptyText: 'No sales in this period' }}
                  columns={[
                    {
                      title: '#',
                      width: 44,
                      render: (_value, _record, index) => <Tag color={index < 3 ? 'gold' : 'default'}>{index + 1}</Tag>,
                    },
                    { title: 'Item', dataIndex: 'name' },
                    { title: 'Qty', dataIndex: 'quantity', width: 80, align: 'right' },
                    {
                      title: 'Revenue',
                      dataIndex: 'revenue',
                      width: 120,
                      align: 'right',
                      render: (value: number) => formatMoney(value, currency),
                    },
                  ]}
                />
              </Card>
            </Col>
          </Row>

          <div style={{ marginTop: 16 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Showing {analytics.orderCount} completed orders. Cash {formatMoney(analytics.byPayment.cash || 0, currency)} · Card{' '}
              {formatMoney(analytics.byPayment.card || 0, currency)} · UPI / Mobile {formatMoney(analytics.byPayment.mobile || 0, currency)} · Other{' '}
              {formatMoney(analytics.byPayment.other || 0, currency)}
              {typeof analytics.totalTax === 'number' && analytics.totalTax > 0 ? ` · GST/Tax ${formatMoney(analytics.totalTax, currency)}` : ''}.
            </Text>
          </div>
        </>
      )}
    </div>
  );
};

export default POSReports;
