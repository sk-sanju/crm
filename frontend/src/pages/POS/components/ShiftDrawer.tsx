import React, { useEffect, useState } from 'react';
import { Alert, Button, Divider, Drawer, InputNumber, Statistic, Typography } from 'antd';
import { ClockCircleOutlined, WalletOutlined } from '@ant-design/icons';
import type { PosShift } from '../types';
import { formatMoney, formatPosDateTime } from '../utils';

const { Text, Title } = Typography;

interface ShiftDrawerProps {
  open: boolean;
  onClose: () => void;
  shift: PosShift | null;
  live: Record<string, number>;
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
  currency,
  processing,
  onOpenShift,
  onCloseShift,
}) => {
  const [openingFloat, setOpeningFloat] = useState(0);
  const [closingCash, setClosingCash] = useState(0);

  useEffect(() => {
    if (open) {
      setOpeningFloat(0);
      setClosingCash(0);
    }
  }, [open]);

  return (
    <Drawer title="Cash counter & shift" placement="right" open={open} onClose={onClose} width={420}>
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Statistic title="Total orders" value={live.orders || 0} />
            <Statistic title="Total sales" value={formatMoney(live.totalSales || 0, currency)} />
            <Statistic title="Cash" value={formatMoney(live.cashSales || 0, currency)} />
            <Statistic title="Card" value={formatMoney(live.cardSales || 0, currency)} />
            <Statistic title="UPI / Mobile" value={formatMoney(live.mobileSales || 0, currency)} />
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
          <Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 12 }}>
            Expected cash balance: {formatMoney((shift.openingFloat || 0) + (live.cashSales || 0), currency)}
          </Text>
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
    </Drawer>
  );
};

export default ShiftDrawer;
