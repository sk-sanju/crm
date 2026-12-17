import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';

const About = () => {
  const navigate = useNavigate();
  return (
    <Result
      status="info"
      title="Xenotrix Technologies"
      subTitle="Enterprise ERP, CRM & Point of Sale Management Platform"
      extra={
        <>
          <p style={{ color: '#595959', marginBottom: 16 }}>
            © {new Date().getFullYear()} Xenotrix Technologies. All rights reserved.
          </p>
          <Button type="primary" onClick={() => navigate('/')}>
            Back to Dashboard
          </Button>
        </>
      }
    />
  );
};

export default About;
