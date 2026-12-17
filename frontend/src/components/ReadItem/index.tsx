import { useEffect, useState } from 'react';
import { Row, Col } from 'antd';
import { useSelector } from 'react-redux';

import dayjs from 'dayjs';
import { dataForRead } from '@/utils/dataStructure';

import { useCrudContext } from '@/context/crud';
import { selectCurrentItem } from '@/redux/crud/selectors';
import { valueByString } from '@/utils/helpers';

import useLanguage from '@/locale/useLanguage';
import { useDate } from '@/settings';

export default function ReadItem({ config }: any) {
  const { dateFormat } = useDate();
  let { readColumns, fields } = config;
  const translate = useLanguage();
  const { result: currentResult }: any = useSelector(selectCurrentItem);
  const { state } = useCrudContext();
  const { isReadBoxOpen } = state;
  const [listState, setListState]: any = useState([]);

  if (fields) readColumns = [...dataForRead({ fields: fields, translate: translate })];
  useEffect(() => {
    const list: any[] = [];
    readColumns.map((props: any) => {
      const propsKey = props.dataIndex;
      const propsTitle = props.title;
      const isDate = props.isDate || false;
      let value = valueByString(currentResult, propsKey);
      if (isDate) {
        value = value ? dayjs(value).format(dateFormat) : '';
      } else if (Array.isArray(value)) {
        value = value
          .map((item: any) =>
            item && typeof item === 'object'
              ? item.itemName || item.name || item.title || item._id
              : String(item)
          )
          .filter(Boolean)
          .join(', ');
      } else if (value && typeof value === 'object') {
        value = value.name || value.taxName || value.itemName || value._id || '';
      }
      list.push({ propsKey, label: propsTitle, value: value });
    });
    setListState(list);
  }, [currentResult]);

  const show = isReadBoxOpen ? { display: 'block', opacity: 1 } : { display: 'none', opacity: 0 };

  const itemsList = listState.map((item: any) => {
    return (
      <Row key={item.propsKey} gutter={[8, 4]} style={{ marginBottom: 4 }}>
        <Col className="gutter-row" xs={9} sm={8}>
          <p style={{ margin: '4px 0', wordBreak: 'break-word' }}>{item.label}</p>
        </Col>
        <Col className="gutter-row" xs={1} sm={2} style={{ textAlign: 'center' }}>
          <p style={{ margin: '4px 0' }}>:</p>
        </Col>
        <Col className="gutter-row" xs={14} sm={14}>
          <p style={{ margin: '4px 0', wordBreak: 'break-word' }}>{item.value}</p>
        </Col>
      </Row>
    );
  });

  return <div style={show}>{itemsList}</div>;
}
