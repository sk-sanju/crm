import React, { useEffect, useState } from 'react';
import { Alert, Button, Divider, Drawer, InputNumber, List, Statistic, Tag, Typography } from 'antd';
import { ClockCircleOutlined, WalletOutlined } from '@ant-design/icons';
import type { PosShift } from '../types';
import { formatMoney, formatPosDateTime, round2 } from '../utils';

const { Text, Title } = Typography;

interface ShiftDrawerProps {
  open: boolean;
  onClose: () => void;
  shift: PosShift | null;
  live: Record<string, number>;
  history?: PosShift[];
  currency: string;
  processing?: boolean;
  onOpenShift: (openingFloat: number) => void;
  onCloseShift: (closingCash: number) => void;
}

const ShiftDrawer: React.FC<ShiftDrawerProps> = ({
  open,
  onClose,
  shift,
  live,
  history = [],
  currency,
  processing,
  onOpenShift,
  onCloseShift,
}) => {
  const [openingFloat, setOpeningFloat] = useState(0);
  const [closingCash, setClosingCash] = useState(0);

  const expectedCash = round2((shift?.openingFloat || 0) + (live.cashSales || 0));
  const variancePreview = round2(closingCash - expectedCash);
  const closedShifts = history.filter((item) => item.status === 'closed');

  useEffect(() => {
    if (open) {
      setOpeningFloat(0);
      setClosingCash(expectedCash);
    }
  }, [open, expectedCash]);

  return (
    <Drawer
      title="Cash counter & shift"
      placement="right"
      open={open}
      onClose={onClose}
      width={420}
      styles={{ wrapper: { maxWidth: '100vw' } }}
    >
      {!shift ? (
        <div>
          <Alert
            type="info"
            showIcon
            message="No active shift"
            description="Start a shift and enter your opening cash balance in the counter before taking orders."
            style={{ marginBottom: 16 }}
          />
          <Text strong style={{ display: 'block' }}>
            Opening cash balance
          </Text>
          <InputNumber
            min={0}
            style={{ width: '100%', marginTop: 6 }}
            value={openingFloat}
            onChange={(value) => setOpeningFloat(Number(value) || 0)}
            addonAfter={currency}
          />
          <Button
            type="primary"
            block
            style={{ marginTop: 16 }}
            icon={<ClockCircleOutlined />}
            loading={processing}
            onClick={() => onOpenShift(openingFloat)}
          >
            Start shift
          </Button>
        </div>
      ) : (
        <div>
          <Alert
            type="success"
            showIcon
            message={`Shift open since ${formatPosDateTime(shift.openedAt)}`}
            style={{ marginBottom: 16 }}
          />
          <Title level={5} style={{ marginTop: 0 }}>
            Live shift summary
          </Title>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
            <Statistic title="Total orders" value={live.orders || 0} />
            <Statistic title="Total sales" value={formatMoney(live.totalSales || 0, currency)} />
            <Statistic title="Cash" value={formatMoney(live.cashSales || 0, currency)} />
            <Statistic title="Card" value={formatMoney(live.cardSales || 0, currency)} />
            <Statistic title="UPI / Mobile" value={formatMoney(live.mobileSales || 0, currency)} />
            <Statistic title="Other" value={formatMoney(live.otherSales || 0, currency)} />
            <Statistic title="Discounts" value={formatMoney(live.discounts || 0, currency)} />
            <Statistic title="Tips" value={formatMoney(live.tips || 0, currency)} />
          </div>
          <Divider />
          <Text strong style={{ display: 'block' }}>
            Opening cash balance
          </Text>
          <div>{formatMoney(shift.openingFloat || 0, currency)}</div>
          <Divider />
          <Text strong style={{ display: 'block' }}>
            Closing cash count
          </Text>
          <InputNumber
            min={0}
            style={{ width: '100%', marginTop: 6 }}
            value={closingCash}
            onChange={(value) => setClosingCash(Number(value) || 0)}
            addonAfter={currency}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 12 }}>
            <Text type="secondary">Expected cash balance: {formatMoney(expectedCash, currency)}</Text>
            <Text style={{ color: variancePreview < 0 ? '#cf1322' : '#389e0d', fontWeight: 600 }}>
              {variancePreview >= 0 ? `+${formatMoney(variancePreview, currency)}` : formatMoney(variancePreview, currency)}
            </Text>
          </div>
          <Button
            danger
            type="primary"
            block
            style={{ marginTop: 16 }}
            icon={<WalletOutlined />}
            loading={processing}
            onClick={() => onCloseShift(closingCash)}
          >
            Close shift & tally cash
          </Button>
        </div>
      )}

      {closedShifts.length > 0 && (
        <>
          <Divider />
          <Title level={5}>Recent Closed Shifts</Title>
          <List
            size="small"
            dataSource={closedShifts.slice(0, 5)}
            renderItem={(entry) => (
              <List.Item style={{ paddingInline: 0 }}>
                <div style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <Text strong>{formatPosDateTime(entry.closedAt || entry.openedAt)}</Text>
                    <Tag color={(entry.difference || 0) < 0 ? 'red' : 'green'}>
                      Diff {formatMoney(entry.difference || 0, currency)}
                    </Tag>
                  </div>
                  <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                    {entry.orders || 0} orders · Sales {formatMoney(entry.totalSales || 0, currency)} · Closed cash{' '}
                    {formatMoney(entry.closingCash || 0, currency)}
                  </div>
                </div>
              </List.Item>
            )}
          />
        </>
      )}
    </Drawer>
  );
};

export default ShiftDrawer;
