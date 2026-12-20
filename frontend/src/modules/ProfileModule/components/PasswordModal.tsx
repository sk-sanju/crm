import { useState } from 'react';
import { useProfileContext } from '@/context/profileContext';
import { request } from '@/request';
import { Form, Input, Modal } from 'antd';

import useLanguage from '@/locale/useLanguage';

const PASSWORD_COMPLEXITY_RE = /^(?=.*[a-z])(?=.*\d).{8,128}$/;

const PasswordModal = () => {
  const translate = useLanguage();

  const { state, profileContextAction } = useProfileContext();
  const { modal } = profileContextAction;
  const { passwordModal } = state;
  const modalTitle = translate('Update Password');

  const [passForm] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const handelSubmit = async (fieldsValue: any) => {
    setSubmitting(true);
    try {
      const entity = 'admin/profile/password';
      const response = await request.patch({ entity, jsonData: fieldsValue });
      if (response?.success === true) {
        passForm.resetFields();
        modal.close();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={modalTitle}
      open={passwordModal.isOpen}
      onCancel={modal.close}
      okText="Update"
      confirmLoading={submitting}
      onOk={() => {
        passForm.submit();
      }}
    >
      <Form form={passForm} layout="vertical" onFinish={handelSubmit}>
        <Form.Item
          label={translate('Current Password')}
          name="currentPassword"
          rules={[
            {
              required: true,
            },
          ]}
        >
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item
          label={translate('New Password')}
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
          hasFeedback
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          label={translate('Confirm Password')}
          name="passwordCheck"
          hasFeedback
          rules={[
            {
              required: true,
            },
            ({ getFieldValue }: any) => ({
              validator(_: any, value: any) {
                if (!value || getFieldValue('password') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(
                  new Error('The two passwords that you entered do not match!')
                );
              },
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default PasswordModal;
