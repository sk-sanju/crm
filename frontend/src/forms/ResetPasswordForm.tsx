import { Form, Input } from 'antd';
import { LockOutlined } from '@ant-design/icons';

const PASSWORD_COMPLEXITY_RE = /^(?=.*[a-z])(?=.*\d).{8,128}$/;

export default function ResetPasswordForm() {
  return (
    <>
      <Form.Item
        name="password"
        rules={[
          {
            required: true,
          },
          {
            validator(_: any, value: any) {
              if (!value) return Promise.resolve();
              if (PASSWORD_COMPLEXITY_RE.test(String(value))) {
                return Promise.resolve();
              }
              return Promise.reject(
                new Error(
                  'Password must be 8-128 characters and include at least one lowercase letter and one digit.'
                )
              );
            },
          },
        ]}
      >
        <Input.Password
          prefix={<LockOutlined className="site-form-item-icon" />}
          placeholder="Password"
          autoComplete="new-password"
          size="large"
        />
      </Form.Item>
      <Form.Item
        name="confirm_password"
        rules={[
          {
            required: true,
          },
          ({ getFieldValue }: any) => ({
            validator(_: any, value: any) {
              if (!value || getFieldValue('password') === value) {
                return Promise.resolve();
              }
              return Promise.reject(new Error('The two passwords that you entered do not match!'));
            },
          }),
        ]}
        hasFeedback
      >
        <Input.Password
          prefix={<LockOutlined className="site-form-item-icon" />}
          placeholder="Confirm password"
          autoComplete="new-password"
          size="large"
        />
      </Form.Item>
    </>
  );
}
