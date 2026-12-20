import { useEffect, useState } from 'react';
import { Row, Col, Card, Statistic, Spin, Alert, Typography, Tabs, Button, Empty, Tag, Divider, Grid } from 'antd';
import {
  WalletOutlined,
  FileTextOutlined,
  ShoppingCartOutlined,
  UserOutlined,
  ExclamationCircleOutlined,
  DownOutlined,
  UpOutlined,
  StockOutlined,
  CreditCardOutlined,
  TeamOutlined,
  ShoppingOutlined,
  BarChartOutlined,
  LineChartOutlined,
  PieChartOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { request } from '@/request';
import { formatDate, formatDatetime } from '@/utils/helpers';
import useLanguage from '@/locale/useLanguage';
import { useSelector } from 'react-redux';
import { selectAuth } from '@/redux/auth/selectors';
import { selectMoneyFormat } from '@/redux/settings/selectors';

const { Title, Text } = Typography;

interface DashboardData {
  revenue: {
    thisMonth: number;
    lastMonth: number;
    thisWeek: number;
    thisYear: number;
    changePercent: number;
  };
  invoices: {
    thisMonth: number;
    thisWeek: number;
  };
  outstanding: {
    amount: number;
    count: number;
  };
  overdue: {
    amount: number;
    count: number;
  };
  products: {
    total: number;
    lowStock: number;
    outOfStock: number;
  };
  customers: {
    total: number;
    newThisMonth: number;
  };
  salesOrders: {
    total: number;
    pending: number;
  };
  quotes: {
    total: number;
    pending: number;
  };
  recentActivity: {
    invoices: any[];
    payments: any[];
  };
}

const COLORS = ['#52008c', '#1890ff', '#52c41a', '#faad14', '#f5222d', '#722ed1', '#13c2c2', '#eb2f96'];

const Dashboard = () => {
  const translate = useLanguage();
  const screens = Grid.useBreakpoint();
  const isNarrow = screens.md === false;
  const auth = useSelector(selectAuth);
  const isLoggedIn = Boolean(auth?.isLoggedIn);
  const userId = auth?.current?._id;
  const moneyFormat = useSelector(selectMoneyFormat);
  const rawCurrency = moneyFormat?.default_currency_code;
  const currency =
    moneyFormat?.currency_symbol === '₹'
      ? 'INR'
      : typeof rawCurrency === 'string' && rawCurrency.trim() && rawCurrency !== 'NA'
        ? rawCurrency.trim()
        : 'INR';

  const [data, setData] = useState<DashboardData | null>(null);
  const [revenueChart, setRevenueChart] = useState<{ labels: string[]; data: number[] }>({ labels: [], data: [] });
  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [lowStock, setLowStock] = useState<any>(null);
  const [inventoryValuation, setInventoryValuation] = useState<any>(null);
  const [paymentBreakdown, setPaymentBreakdown] = useState<any>(null);
  const [topCustomers, setTopCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');

  const formatCurrency = (amount: number) => {
    const safeAmount = Number(amount) || 0;
    const locale = currency === 'INR' ? 'en-IN' : 'en-GB';
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(safeAmount);
    } catch {
      return `₹${safeAmount.toFixed(2)}`;
    }
  };

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat('en-IN').format(Number(num) || 0);
  };

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const [
        overviewRes,
        revenueChartRes,
        topProductsRes,
        lowStockRes,
        inventoryValuationRes,
        paymentBreakdownRes,
        topCustomersRes,
      ] = await Promise.all([
        request.get({ entity: '/dashboard/overview' }),
        request.get({ entity: '/dashboard/revenue-chart' }),
        request.get({ entity: '/dashboard/top-products?limit=5' }),
        request.get({ entity: '/dashboard/low-stock' }),
        request.get({ entity: '/dashboard/inventory-valuation' }),
        request.get({ entity: '/dashboard/payment-breakdown' }),
        request.get({ entity: '/dashboard/top-customers?limit=5' }),
      ]);

      if (overviewRes.success) setData(overviewRes.result as DashboardData);
      if (revenueChartRes.success) setRevenueChart(revenueChartRes.result as { labels: string[]; data: number[] });
      if (topProductsRes.success) setTopProducts(topProductsRes.result as any[]);
      if (lowStockRes.success) setLowStock(lowStockRes.result);
      if (inventoryValuationRes.success) setInventoryValuation(inventoryValuationRes.result);
      if (paymentBreakdownRes.success) setPaymentBreakdown(paymentBreakdownRes.result);
      if (topCustomersRes.success) setTopCustomers(topCustomersRes.result as any[]);
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isLoggedIn) {
      fetchDashboardData();
    }
  }, [isLoggedIn, userId]);

  if (loading) {
    return (
      <div style={{ padding: 48, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!data) {
    return (
      <Alert message={translate('failed_to_load_dashboard')} type="error" showIcon />
    );
  }

  const stats = [
    {
      title: translate('revenue_this_month'),
      value: formatCurrency(data.revenue.thisMonth),
      icon: <WalletOutlined style={{ color: '#52c41a', fontSize: 18 }} />,
      iconBg: '#f6ffed',
      change: data.revenue.changePercent >= 0 ? `+${data.revenue.changePercent}%` : `${data.revenue.changePercent}%`,
      changeIcon: data.revenue.changePercent >= 0 ? <UpOutlined /> : <DownOutlined />,
      changeColor: data.revenue.changePercent >= 0 ? '#52c41a' : '#ff4d4f',
      subTitle: translate('this_month'),
    },
    {
      title: translate('invoices_this_month'),
      value: formatNumber(data.invoices.thisMonth),
      icon: <FileTextOutlined style={{ color: '#1890ff', fontSize: 18 }} />,
      iconBg: '#e6f4ff',
      subTitle: `${formatNumber(data.invoices.thisWeek)} ${translate('this_week') || 'this week'}`,
    },
    {
      title: translate('outstanding_amount'),
      value: formatCurrency(data.outstanding.amount),
      icon: <ShoppingCartOutlined style={{ color: '#faad14', fontSize: 18 }} />,
      iconBg: '#fffbe6',
      subTitle: `${data.outstanding.count} ${translate('invoices')}`,
    },
    {
      title: translate('overdue_amount'),
      value: formatCurrency(data.overdue.amount),
      icon: <ExclamationCircleOutlined style={{ color: '#ff4d4f', fontSize: 18 }} />,
      iconBg: '#fff2f0',
      subTitle: `${data.overdue.count} ${translate('invoices')}`,
    },
    {
      title: translate('total_products'),
      value: formatNumber(data.products.total),
      icon: <StockOutlined style={{ color: '#722ed1', fontSize: 18 }} />,
      iconBg: '#f9f0ff',
      subTitle: `${data.products.lowStock} ${translate('low_stock')}, ${data.products.outOfStock} ${translate('out_of_stock')}`,
    },
    {
      title: translate('total_customers'),
      value: formatNumber(data.customers.total),
      icon: <UserOutlined style={{ color: '#13c2c2', fontSize: 18 }} />,
      iconBg: '#e6fffb',
      subTitle: `+${data.customers.newThisMonth} ${translate('this_month')}`,
    },
  ];

  const tabItems = [
    {
      key: 'overview',
      label: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <BarChartOutlined /> {translate('overview')}
        </span>
      ),
      children: (
        <div style={{ padding: isNarrow ? 12 : 24 }}>
          <Card
            title={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <LineChartOutlined /> {translate('revenue_trend')}
              </span>
            }
            style={{ marginBottom: 20, borderRadius: 10, border: '1px solid #edf0f5' }}
          >
            <div style={{ height: isNarrow ? 220 : 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={revenueChart.labels.map((label, i) => ({ name: label, value: revenueChart.data[i] }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="name" stroke="#8c8c8c" fontSize={12} />
                  <YAxis stroke="#8c8c8c" fontSize={12} tickFormatter={(v) => formatCurrency(v)} />
                  <Tooltip formatter={(value: any) => [formatCurrency(Number(value) || 0), translate('revenue')]} />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#165DFF"
                    strokeWidth={2.5}
                    dot={{ fill: '#165DFF', strokeWidth: 2, r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Row gutter={[20, 20]} align="stretch">
            <Col xs={24} lg={12}>
              <Card
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <ShoppingOutlined /> {translate('top_products')}
                  </span>
                }
                style={{ borderRadius: 10, border: '1px solid #edf0f5', height: '100%' }}
              >
                {topProducts.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={translate('no_sales_data')} style={{ padding: 32 }} />
                ) : (
                  <div style={{ maxHeight: 400, overflow: 'auto' }}>
                    {topProducts.map((product, index) => (
                      <div
                        key={product._id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '12px 0',
                          borderBottom: index < topProducts.length - 1 ? '1px solid #f0f0f0' : 'none',
                        }}
                      >
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            background: COLORS[index % COLORS.length],
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fff',
                            fontWeight: 600,
                            fontSize: 12,
                            flexShrink: 0,
                          }}
                        >
                          {index + 1}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {product.name}
                          </div>
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {product.totalQuantity} {translate('units_sold')} • {formatCurrency(product.totalRevenue)} {translate('revenue')}
                          </Text>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontWeight: 600, color: '#22075e' }}>{formatCurrency(product.totalRevenue)}</div>
                          <Text type="secondary" style={{ fontSize: 11 }}>{product.orderCount} {translate('orders')}</Text>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <ExclamationCircleOutlined /> {translate('low_stock_alerts')}
                  </span>
                }
                style={{ borderRadius: 10, border: '1px solid #edf0f5', height: '100%' }}
              >
                {lowStock && lowStock.summary.total > 0 ? (
                  <div style={{ maxHeight: 400, overflow: 'auto' }}>
                    {[
                      { items: lowStock.outOfStock, label: translate('out_of_stock'), color: '#ff4d4f', icon: <ExclamationCircleOutlined /> },
                      { items: lowStock.critical, label: translate('critical'), color: '#faad14', icon: <ExclamationCircleOutlined style={{ color: '#faad14' }} /> },
                      { items: lowStock.warning, label: translate('warning'), color: '#1890ff', icon: <ExclamationCircleOutlined style={{ color: '#1890ff' }} /> },
                    ].map(
                      (group) =>
                        group.items.length > 0 && (
                          <div key={group.label}>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '8px 0 4px',
                                color: group.color,
                                fontWeight: 600,
                                fontSize: 12,
                                textTransform: 'uppercase',
                              }}
                            >
                              {group.icon} {group.label} ({group.items.length})
                            </div>
                            {group.items.map((product: any) => (
                              <div
                                key={product._id}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  flexWrap: 'wrap',
                                  gap: 8,
                                  padding: '8px 0',
                                  borderBottom: '1px solid #f5f5f5',
                                }}
                              >
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {product.name}
                                  </div>
                                  <Text type="secondary" style={{ fontSize: 11 }}>
                                    {product.sku || '-'} • {product.category?.name || translate('uncategorized')}
                                  </Text>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'right', flexShrink: 0 }}>
                                  <span style={{ fontWeight: 600, color: group.color }}>
                                    {product.availableQuantity} / {product.minStock} {product.unit}
                                  </span>
                                  <span style={{ color: '#8c8c8c', fontSize: 12 }}>
                                    {formatCurrency(product.stockQuantity * product.costPrice)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )
                    )}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                    <ExclamationCircleOutlined style={{ fontSize: 40, color: '#52c41a' }} />
                    <Text type="secondary">{translate('all_products_stocked')}</Text>
                  </div>
                )}
              </Card>
            </Col>
          </Row>
        </div>
      ),
    },
    {
      key: 'analytics',
      label: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <PieChartOutlined /> {translate('analytics')}
        </span>
      ),
      children: (
        <div style={{ padding: isNarrow ? 12 : 24 }}>
          <Row gutter={[20, 20]} align="stretch">
            <Col xs={24} lg={12}>
              <Card
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <WalletOutlined /> {translate('inventory_valuation')}
                  </span>
                }
                style={{ borderRadius: 10, border: '1px solid #edf0f5', height: '100%' }}
              >
                {inventoryValuation && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 16, marginBottom: 24 }}>
                      <Statistic title={translate('cost_value')} value={formatCurrency(inventoryValuation.summary.totalCostValue)} precision={2} />
                      <Statistic title={translate('retail_value')} value={formatCurrency(inventoryValuation.summary.totalRetailValue)} precision={2} />
                      <Statistic title={translate('potential_profit')} value={formatCurrency(inventoryValuation.summary.potentialProfit)} precision={2} styles={{ content: { color: '#52c41a' } }} />
                      <Statistic title={translate('margin')} value={`${inventoryValuation.summary.marginPercent}%`} styles={{ content: { color: '#1890ff' } }} />
                    </div>
                    <Divider />
                    <div style={{ height: 280 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={Object.entries(inventoryValuation.byCategory).map(([name, val]: [string, any], i) => ({
                              name,
                              value: val.retailValue,
                              color: COLORS[i % COLORS.length],
                            }))}
                            cx="50%"
                            cy="50%"
                            innerRadius={isNarrow ? 45 : 60}
                            outerRadius={isNarrow ? 80 : 100}
                            fill="#8884d8"
                            paddingAngle={2}
                            dataKey="value"
                            nameKey="name"
                            label={isNarrow ? false : ({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
                          >
                            {Object.entries(inventoryValuation.byCategory).map((_, i) => (
                              <Cell key={`cell-${i}`} fill={COLORS[i % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(value: any) => [formatCurrency(Number(value) || 0), translate('retail_value')]} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <CreditCardOutlined /> {translate('payment_methods')}
                  </span>
                }
                style={{ borderRadius: 10, border: '1px solid #edf0f5', height: '100%' }}
              >
                {paymentBreakdown && paymentBreakdown.breakdown.length > 0 ? (
                  <div style={{ maxHeight: 450, overflow: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid #f0f0f0' }}>
                      <span>{translate('total_collected')}</span>
                      <span style={{ fontWeight: 600, fontSize: 18, color: '#22075e' }}>{formatCurrency(paymentBreakdown.total)}</span>
                    </div>
                    {paymentBreakdown.breakdown.map((item: any, index: number) => (
                      <div key={item.method} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: index < paymentBreakdown.breakdown.length - 1 ? '1px solid #f0f0f0' : 'none' }}>
                        <div style={{ width: 12, height: 12, borderRadius: '50%', background: COLORS[index % COLORS.length], flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{item.method}</div>
                          <Text type="secondary" style={{ fontSize: 12 }}>{item.count} {translate('transactions')}</Text>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontWeight: 600 }}>{formatCurrency(item.amount)}</div>
                          <Text type="secondary" style={{ fontSize: 11 }}>{item.percentage}%</Text>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={translate('no_payment_data')} style={{ padding: 32 }} />
                )}
              </Card>
            </Col>
          </Row>

          <Row gutter={[20, 20]} style={{ marginTop: 20 }}>
            <Col xs={24}>
              <Card
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <TeamOutlined /> {translate('top_customers')}
                  </span>
                }
                style={{ borderRadius: 10, border: '1px solid #edf0f5' }}
              >
                {topCustomers.length > 0 ? (
                  <div style={{ maxHeight: 350, overflow: 'auto' }}>
                    {topCustomers.map((customer: any, index: number) => (
                      <div key={customer._id} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: '12px 0', borderBottom: index < topCustomers.length - 1 ? '1px solid #f0f0f0' : 'none' }}>
                        <div style={{ width: 28, height: 28, borderRadius: '50%', background: COLORS[index % COLORS.length], display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 600, fontSize: 12, flexShrink: 0 }}>
                          {index + 1}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {customer.name || translate('unknown_customer')}
                          </div>
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {customer.email || ''} {customer.phone ? `• ${customer.phone}` : ''}
                          </Text>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontWeight: 600, color: '#22075e' }}>{formatCurrency(customer.totalSpent)}</div>
                          <Text type="secondary" style={{ fontSize: 11 }}>{customer.orderCount} {translate('orders')}</Text>
                        </div>
                        <div style={{ textAlign: 'right', minWidth: 96, flexShrink: 0 }}>
                          <Text type="secondary" style={{ fontSize: 11 }}>
                            {customer.lastOrder ? formatDate(customer.lastOrder) : '-'}
                          </Text>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={translate('no_customer_data')} style={{ padding: 32 }} />
                )}
              </Card>
            </Col>
          </Row>
        </div>
      ),
    },
    {
      key: 'activity',
      label: (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ShoppingCartOutlined /> {translate('recent_activity')}
        </span>
      ),
      children: (
        <div style={{ padding: isNarrow ? 12 : 24 }}>
          <Row gutter={[20, 20]} align="stretch">
            <Col xs={24} lg={12}>
              <Card
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <FileTextOutlined /> {translate('recent_invoices')}
                  </span>
                }
                style={{ borderRadius: 10, border: '1px solid #edf0f5', height: '100%' }}
              >
                {data.recentActivity.invoices.length > 0 ? (
                  <div style={{ maxHeight: 500, overflow: 'auto' }}>
                    {data.recentActivity.invoices.map((invoice: any) => (
                      <div key={invoice._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '12px 0', borderBottom: '1px solid #f0f0f0' }}>
                        <div style={{ minWidth: 140, flex: '1 1 160px' }}>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            #{invoice.number} - {invoice.client?.name || translate('unknown')}
                          </div>
                          <Text type="secondary" style={{ fontSize: 12 }}>{formatDatetime(invoice.created)}</Text>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, textAlign: 'right' }}>
                          <span style={{ fontWeight: 600, color: '#22075e' }}>{formatCurrency(invoice.total)}</span>
                          <Tag color={invoice.paymentStatus === 'paid' ? 'green' : invoice.paymentStatus === 'partially' ? 'gold' : 'red'}>
                            {translate(invoice.paymentStatus)}
                          </Tag>
                          <Tag color={invoice.status === 'draft' ? 'default' : invoice.status === 'sent' ? 'blue' : invoice.status === 'cancelled' ? 'red' : 'green'}>
                            {translate(invoice.status)}
                          </Tag>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={translate('no_recent_invoices')} style={{ padding: 32 }} />
                )}
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <CreditCardOutlined /> {translate('recent_payments')}
                  </span>
                }
                style={{ borderRadius: 10, border: '1px solid #edf0f5', height: '100%' }}
              >
                {data.recentActivity.payments.length > 0 ? (
                  <div style={{ maxHeight: 500, overflow: 'auto' }}>
                    {data.recentActivity.payments.map((payment: any) => (
                      <div key={payment._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '12px 0', borderBottom: '1px solid #f0f0f0' }}>
                        <div style={{ minWidth: 140, flex: '1 1 160px' }}>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {payment.number} - {payment.client?.name || translate('unknown')}
                          </div>
                          <Text type="secondary" style={{ fontSize: 12 }}>{formatDatetime(payment.created)}</Text>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, textAlign: 'right' }}>
                          <span style={{ fontWeight: 600, color: '#52c41a' }}>{formatCurrency(payment.amount)}</span>
                          <Tag color="blue">{payment.paymentMode?.name || payment.paymentMethod || translate('payment')}</Tag>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={translate('no_recent_payments')} style={{ padding: 32 }} />
                )}
              </Card>
            </Col>
          </Row>
        </div>
      ),
    },
  ];

  return (
    <div className="dashboard-page" style={{ width: '100%' }}>
      <div
        style={{
          marginBottom: 24,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div>
          <Title level={2} style={{ margin: 0, color: '#22075e' }}>{translate('dashboard')}</Title>
          <Text type="secondary">{translate('dashboard_subtitle')}</Text>
        </div>
        <Button type="primary" icon={<SyncOutlined />} onClick={fetchDashboardData}>
          {translate('refresh')}
        </Button>
      </div>

      <Row gutter={[20, 20]} align="stretch" style={{ marginBottom: 24 }}>
        {stats.map((stat, index) => (
          <Col key={index} xs={24} sm={12} md={8} lg={8} xl={8}>
            <Card
              style={{
                borderRadius: 12,
                border: '1px solid #e8ecf2',
                boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
                height: '100%',
              }}
              styles={{
                body: {
                  padding: '18px 20px',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 12,
                },
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {stat.title}
                </Text>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: stat.iconBg,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {stat.icon}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 24, fontWeight: 700, color: '#0f172a', lineHeight: 1.2 }}>
                  {stat.value}
                </span>
                {stat.change && (
                  <span style={{ color: stat.changeColor, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
                    {stat.changeIcon} {stat.change}
                  </span>
                )}
              </div>

              <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.4 }}>
                {stat.subTitle}
              </Text>
            </Card>
          </Col>
        ))}
      </Row>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={tabItems}
        tabBarStyle={{ padding: isNarrow ? '0 12px' : '0 24px', margin: 0 }}
        style={{
          background: '#fff',
          borderRadius: 12,
          border: '1px solid #e8ecf2',
          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
        }}
      />
    </div>
  );
};

export default Dashboard;