import { useState, useEffect, useMemo } from 'react';
import { request } from '@/request';
import useFetch from '@/hooks/useFetch';
import { Select, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import color from '@/utils/color';
import { get } from '@/utils/helpers';
import useLanguage from '@/locale/useLanguage';

const SelectAsync = ({
  entity,
  displayLabels = ['name'],
  outputValue = '_id',
  redirectLabel = 'Add New',
  withRedirect = false,
  urlToRedirect = '/',
  placeholder = 'select',
  loadDefault = false,
  allowClear = false,
  value,
  onChange,
}: any) => {
  const translate = useLanguage();
  const [selectOptions, setOptions]: any = useState([]);
  const [currentValue, setCurrentValue]: any = useState(undefined);
  const [fallbackRecord, setFallbackRecord]: any = useState(null);

  const navigate = useNavigate();
  const normalizedEntity = String(entity || '').toLowerCase();

  const asyncList = () => {
    return request.listAll({ entity: normalizedEntity });
  };
  const { result, isLoading: fetchIsLoading, isSuccess, fetchData }: any = useFetch(asyncList);

  useEffect(() => {
    fetchData();
  }, [normalizedEntity, fetchData]);

  useEffect(() => {
    if (isSuccess && Array.isArray(result)) {
      setOptions(result);
    } else if (Array.isArray(result) && result.length === 0) {
      setOptions([]);
    }
  }, [isSuccess, result]);

  const formatLabels = (optionField: any) => {
    return displayLabels
      .map((x: any) => get(optionField, x))
      .filter((v: any) => v !== undefined && v !== null && v !== '')
      .join(' ');
  };

  useEffect(() => {
    if (value !== undefined && value !== null && value !== '') {
      const val = typeof value === 'object' ? (value?.[outputValue] ?? value?._id ?? value) : value;
      if (typeof value === 'object') {
        setFallbackRecord(value);
      }
      setCurrentValue(val);
    } else {
      setCurrentValue(undefined);
      setFallbackRecord(null);
    }
  }, [value, outputValue]);

  useEffect(() => {
    if (!loadDefault) return;
    if (value !== undefined && value !== null && value !== '') return;
    if (!Array.isArray(selectOptions) || selectOptions.length === 0) return;

    const defaultOpt = selectOptions.find(
      (opt: any) => opt?.enabled !== false && opt?.isDefault === true
    );
    if (defaultOpt) {
      const val = defaultOpt[outputValue] ?? defaultOpt;
      setCurrentValue(val);
      onChange?.(val);
    }
  }, [loadDefault, selectOptions, value, outputValue]);

  const handleSelectChange = (newValue: any) => {
    if (newValue === 'redirectURL') {
      if (withRedirect) {
        navigate(urlToRedirect);
      }
      return;
    }
    if (newValue === undefined || newValue === null || newValue === '') {
      setCurrentValue(undefined);
      setFallbackRecord(null);
      onChange?.(undefined);
      return;
    }
    const val = newValue?.[outputValue] ?? newValue;
    setCurrentValue(val);
    onChange?.(val);
  };

  const options = useMemo(() => {
    const list: Array<{ value: any; label: string; color?: string }> = [];
    const seen = new Set<string>();

    (selectOptions || [])
      .filter((optionField: any) => optionField?.enabled !== false)
      .forEach((optionField: any) => {
        const optVal = optionField?.[outputValue] ?? optionField;
        const optKey = String(optVal);
        if (seen.has(optKey)) return;
        seen.add(optKey);

        const label = formatLabels(optionField) || optKey;
        const currentColor = optionField?.[outputValue]?.color ?? optionField?.color;
        const labelColor = color.find((x: any) => x.color === currentColor);
        list.push({ value: optVal, label, color: labelColor?.color });
      });

    if (
      currentValue !== undefined &&
      currentValue !== null &&
      currentValue !== '' &&
      !seen.has(String(currentValue))
    ) {
      const fallbackLabel = fallbackRecord
        ? formatLabels(fallbackRecord) || String(currentValue)
        : outputValue === 'taxValue'
          ? `${currentValue}%`
          : String(currentValue);
      list.unshift({ value: currentValue, label: fallbackLabel });
    }

    return list;
  }, [selectOptions, currentValue, fallbackRecord, outputValue, displayLabels]);

  return (
    <Select
      showSearch
      allowClear={allowClear}
      loading={fetchIsLoading}
      value={currentValue}
      onChange={handleSelectChange}
      onOpenChange={(open) => {
        if (open) fetchData();
      }}
      placeholder={placeholder}
      optionFilterProp="label"
      filterOption={(input: string, option: any) =>
        String(option?.label ?? '')
          .toLowerCase()
          .includes(input.toLowerCase())
      }
      style={{ width: '100%' }}
    >
      {options.map((option) => (
        <Select.Option key={String(option.value)} value={option.value} label={option.label}>
          {option.color ? (
            <Tag bordered={false} color={option.color}>
              {option.label}
            </Tag>
          ) : (
            option.label
          )}
        </Select.Option>
      ))}
      {withRedirect && redirectLabel && (
        <Select.Option value="redirectURL" label={translate(redirectLabel)}>
          {`+ ${translate(redirectLabel)}`}
        </Select.Option>
      )}
    </Select>
  );
};

export default SelectAsync;
