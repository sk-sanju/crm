import {
  ArrowLeftOutlined,
  EnvironmentOutlined,
  GlobalOutlined,
  MailOutlined,
  PhoneOutlined,
} from '@ant-design/icons';
import { Button, Card, Descriptions, Divider, Space, Tag, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import logoIcon from '@/style/images/logo-icon.svg';

const { Title, Text, Paragraph } = Typography;

const About = () => {
  const navigate = useNavigate();

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <Card style={{ borderRadius: 10, border: '1px solid #edf0f5' }}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
          <img
            src={logoIcon}
            alt="Xenotrix Technologies"
            style={{ width: 48, height: 48, borderRadius: 10, flexShrink: 0 }}
          />
          <div>
            <Space wrap size={8}>
              <Title level={3} style={{ margin: 0, color: '#0A143C' }}>
                Xenotrix Technologies
              </Title>
              <Tag color="cyan" style={{ margin: 0 }}>
                XenoCRM
              </Tag>
            </Space>
            <Text type="secondary" style={{ display: 'block' }}>
              Enterprise ERP, CRM &amp; Point of Sale Platform
            </Text>
          </div>
        </div>

        <Paragraph style={{ color: '#434343', marginBottom: 20 }}>
          Built in Kerala, India by Xenotrix Technologies to simplify billing, customer management,
          inventory tracking, and POS operations for modern retail and wholesale businesses.
        </Paragraph>

        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label={<Space size={6}><EnvironmentOutlined /> Location</Space>}>
            Kerala, India
          </Descriptions.Item>
          <Descriptions.Item label={<Space size={6}><GlobalOutlined /> Website</Space>}>
            <a href="https://www.xenotrix.in" target="_blank" rel="noopener noreferrer">
              www.xenotrix.in
            </a>
          </Descriptions.Item>
          <Descriptions.Item label={<Space size={6}><MailOutlined /> Email</Space>}>
            <a href="mailto:support@xenotrix.in">support@xenotrix.in</a>
          </Descriptions.Item>
          <Descriptions.Item label={<Space size={6}><PhoneOutlined /> Phone</Space>}>
            <a href="tel:+919995541316">+91 99955 41316</a>
          </Descriptions.Item>
        </Descriptions>

        <Divider style={{ margin: '20px 0 16px' }} />

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <Text type="secondary" style={{ fontSize: 12 }}>
            © {new Date().getFullYear()} Xenotrix Technologies. All rights reserved.
          </Text>
          <Space wrap>
            <Button
              type="primary"
              icon={<GlobalOutlined />}
              href="https://www.xenotrix.in"
              target="_blank"
              rel="noopener noreferrer"
            >
              Visit Website
            </Button>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/')}>
              Back to Dashboard
            </Button>
          </Space>
        </div>
      </Card>
    </div>
  );
};

export default About;
