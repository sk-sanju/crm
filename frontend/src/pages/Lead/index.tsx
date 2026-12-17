import { ShopOutlined, UserAddOutlined } from '@ant-design/icons';
import { notification } from 'antd';
import { useDispatch } from 'react-redux';

import CrudModule from '@/modules/CrudModule/CrudModule';
import DynamicForm from '@/forms/DynamicForm';
import { fields } from './config';

import useLanguage from '@/locale/useLanguage';
import { request } from '@/request';
import { crud } from '@/redux/crud/actions';

export default function Lead() {
  const translate = useLanguage();
  const dispatch: any = useDispatch();
  const entity = 'lead';
  const searchConfig = {
    displayLabels: ['firstName', 'lastName'],
    searchFields: 'firstName,lastName,email,company',
  };
  const deleteModalLabels = ['firstName', 'lastName'];

  const convertLead = async (record: any, buyerType: 'retail' | 'wholesale') => {
    if (!record?._id) return;
    const response = await request.post({
      entity: `/lead/convert/${record._id}`,
      jsonData: { buyerType },
    });
    if (response?.success) {
      notification.success({
        message: response.message || `Lead converted to ${buyerType === 'wholesale' ? 'Wholesale' : 'Retail'} Customer`,
      });
      dispatch(crud.list({ entity }));
    }
  };

  const Labels = {
    PANEL_TITLE: translate('lead'),
    DATATABLE_TITLE: translate('lead_list'),
    ADD_NEW_ENTITY: translate('add_new_lead'),
    ENTITY_NAME: translate('lead'),
  };
  const configPage = {
    entity,
    ...Labels,
  };
  const config = {
    ...configPage,
    fields,
    searchConfig,
    deleteModalLabels,
    extra: [
      {
        key: 'convert-retail',
        label: translate('convert_to_retail_customer'),
        icon: <UserAddOutlined />,
        onAction: (record: any) => convertLead(record, 'retail'),
      },
      {
        key: 'convert-wholesale',
        label: translate('convert_to_wholesale_customer'),
        icon: <ShopOutlined />,
        onAction: (record: any) => convertLead(record, 'wholesale'),
      },
    ],
  };
  return (
    <CrudModule
      createForm={<DynamicForm fields={fields} />}
      updateForm={<DynamicForm fields={fields} />}
      config={config}
    />
  );
}
