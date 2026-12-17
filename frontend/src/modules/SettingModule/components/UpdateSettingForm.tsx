import { useEffect, useRef } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { settingsAction } from '@/redux/settings/actions';
import { selectSettings } from '@/redux/settings/selectors';

import { Button, Form } from 'antd';
import Loading from '@/components/Loading';
import useLanguage from '@/locale/useLanguage';
import { notification } from 'antd';

export default function UpdateSettingForm({ config, children, withUpload, uploadSettingKey }: any) {
  let { entity, settingsCategory } = config;
  const dispatch: any = useDispatch();
  const { result, isLoading, isSuccess }: any = useSelector(selectSettings);
  const translate = useLanguage();
  const [form] = Form.useForm();
  const pendingUploadClearRef = useRef(false);

  const onSubmit = (fieldsValue: any) => {
    if (withUpload) {
      if (fieldsValue.file && fieldsValue.file[0]?.originFileObj) {
        fieldsValue.file = fieldsValue.file[0].originFileObj;
      } else {
        notification.error({
          message: translate('Please select a file to upload.'),
        });
        return;
      }
      pendingUploadClearRef.current = true;
      dispatch(
        settingsAction.upload({ entity, settingKey: uploadSettingKey, jsonData: fieldsValue })
      );
    } else {
      const settings: any[] = [];

      for (const [key, value] of Object.entries(fieldsValue)) {
        settings.push({ settingKey: key, settingValue: value });
      }

      dispatch(settingsAction.updateMany({ entity, jsonData: { settings } }));
    }
  };

  useEffect(() => {
    const current = result[settingsCategory];

    form.setFieldsValue(current);
    if (withUpload && pendingUploadClearRef.current && !isLoading && isSuccess) {
      form.setFieldValue('file', undefined);
      pendingUploadClearRef.current = false;
    }
  }, [result, isLoading, isSuccess, withUpload]);

  return (
    <div>
      <Loading isLoading={isLoading}>
        <Form
          form={form}
          onFinish={onSubmit}
          labelCol={{ xs: { span: 24 }, sm: { span: 8 } }}
          labelAlign="left"
          wrapperCol={{ xs: { span: 24 }, sm: { span: 16 } }}
        >
          {children}
          <Form.Item
            style={{
              display: 'inline-block',
              paddingRight: '5px',
            }}
          >
            <Button type="primary" htmlType="submit">
              {translate('Save')}
            </Button>
          </Form.Item>
          <Form.Item
            style={{
              display: 'inline-block',
              paddingLeft: '5px',
            }}
          >
            {/* <Button onClick={() => console.log('Cancel clicked')}>{translate('Cancel')}</Button> */}
          </Form.Item>
        </Form>
      </Loading>
    </div>
  );
}
