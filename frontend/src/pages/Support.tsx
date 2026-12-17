import {
  ArrowLeftOutlined,
  MailOutlined,
  PhoneOutlined,
  QuestionCircleOutlined,
  WhatsAppOutlined,
} from '@ant-design/icons';
import { Button, Card, Col, Row, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';

const { Title, Text, Paragraph } = Typography;

const SUPPORT_CHANNELS = [
  {
    key: 'whatsapp',
    title: 'WhatsApp',
    detail: '+91 99955 41316',
    description: 'Chat with our team for quick setup, billing, or troubleshooting help.',
    actionLabel: 'Chat on WhatsApp',
    href: 'https://wa.me/919995541316?text=Hello%20Xenotrix%20Support%2C%20I%20need%20help%20with%20XenoCRM.',
    external: true,
    icon: <WhatsAppOutlined style={{ fontSize: 22, color: '#16a34a' }} />,
    iconBg: '#f0fdf4',
    buttonType: 'primary' as const,
  },
  {
    key: 'mail',
    title: 'Email',
    detail: 'support@xenotrix.in',
    description: 'Send support enquiries, screenshots, or feature requests by email.',
    actionLabel: 'Send Email',
    href: 'mailto:support@xenotrix.in?subject=XenoCRM%20Support%20Request',
    external: false,
    icon: <MailOutlined style={{ fontSize: 22, color: '#1640D6' }} />,
    iconBg: '#eff6ff',
    buttonType: 'default' as const,
  },
  {
    key: 'call',
    title: 'Call',
    detail: '+91 99955 41316',
    description: 'Speak directly with our support desk during business hours.',
    actionLabel: 'Call Now',
    href: 'tel:+919995541316',
    external: false,
    icon: <PhoneOutlined style={{ fontSize: 22, color: '#339393' }} />,
    iconBg: '#f0fdfa',
    buttonType: 'default' as const,
  },
];

const Support = () => {
  const navigate = useNavigate();

  return (
    <div style={{ maxWidth: 880, margin: '24px auto' }}>
      <Card style={{ borderRadius: 10, border: '1px solid #edf0f5' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                background: '#f0fdfa',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <QuestionCircleOutlined style={{ fontSize: 22, color: '#339393' }} />
            </div>
            <div>
              <Title level={3} style={{ margin: 0, color: '#0A143C' }}>
                Support
              </Title>
              <Text type="secondary">
                Reach the Xenotrix Technologies support team via WhatsApp, email, or phone.
              </Text>
            </div>
          </div>

          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/')}>
            Back to Dashboard
          </Button>
        </div>

        <Row gutter={[16, 16]} align="stretch">
          {SUPPORT_CHANNELS.map((channel) => (
            <Col xs={24} md={8} key={channel.key}>
              <Card
                size="small"
                style={{
                  borderRadius: 10,
                  border: '1px solid #edf0f5',
                  height: '100%',
                }}
                styles={{
                  body: {
                    display: 'flex',
                    flexDirection: 'column',
                    height: '100%',
                    padding: 18,
                  },
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: channel.iconBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 14,
                  }}
                >
                  {channel.icon}
                </div>

                <Title level={5} style={{ margin: '0 0 4px', color: '#0A143C' }}>
                  {channel.title}
                </Title>
                <Text strong style={{ display: 'block', marginBottom: 8, color: '#22075e' }}>
                  {channel.detail}
                </Text>
                <Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 18, flex: 1 }}>
                  {channel.description}
                </Paragraph>

                <Button
                  type={channel.buttonType}
                  block
                  href={channel.href}
                  target={channel.external ? '_blank' : undefined}
                  rel={channel.external ? 'noopener noreferrer' : undefined}
                >
                  {channel.actionLabel}
                </Button>
              </Card>
            </Col>
          ))}
        </Row>
      </Card>
    </div>
  );
};

export default Support;
