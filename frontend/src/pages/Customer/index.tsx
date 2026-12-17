import CrudModule from '@/modules/CrudModule/CrudModule';
import DynamicForm from '@/forms/DynamicForm';
import { fields } from './config';

import useLanguage from '@/locale/useLanguage';

export type CustomerSegment = 'retail' | 'wholesale';

interface CustomerProps {
  customerType?: CustomerSegment;
}

export default function Customer({ customerType = 'retail' }: CustomerProps) {
  const translate = useLanguage();
  const entity = 'client';
  const labelPrefix = customerType === 'wholesale' ? 'wholesale_customer' : 'retail_customer';

  const searchConfig = {
    displayLabels: ['name'],
    searchFields: 'name',
  };
  const deleteModalLabels = ['name'];

  const Labels = {
    PANEL_TITLE: translate(labelPrefix),
    DATATABLE_TITLE: translate(`${labelPrefix}_list`),
    ADD_NEW_ENTITY: translate(`add_new_${labelPrefix}`),
    ENTITY_NAME: translate(labelPrefix),
  };
  const config = {
    entity,
    ...Labels,
    fields,
    searchConfig,
    deleteModalLabels,
    listOptions: {
      filter: 'customerType',
      equal: customerType,
    },
    createDefaults: {
      customerType,
    },
  };
  return (
    <CrudModule
      createForm={<DynamicForm fields={fields} />}
      updateForm={<DynamicForm fields={fields} />}
      config={config}
    />
  );
}
