import { useState, useEffect, useCallback, useMemo, useRef } from 'react';

import { request } from '@/request';
import useOnFetch from '@/hooks/useOnFetch';
import useDebounce from '@/hooks/useDebounce';
import { useNavigate } from 'react-router-dom';
import { get } from '@/utils/helpers';

import { Select, Empty } from 'antd';
import useLanguage from '@/locale/useLanguage';

export default function AutoCompleteAsync({
  entity,
  displayLabels = ['name'],
  searchFields = 'name',
  outputValue = '_id',
  redirectLabel = 'Add New',
  withRedirect = false,
  urlToRedirect = '/',
  placeholder,
  allowClear = true,
  value, /// this is for update / controlled form
  onChange, /// this is for update / controlled form
}: any) {
  const translate = useLanguage();
  const navigate = useNavigate();
  const normalizedEntity = String(entity || '').toLowerCase();

  const addNewValue = { value: 'redirectURL', label: `+ ${translate(redirectLabel)}` };

  const [selectOptions, setOptions]: any = useState([]);
  const [resolvedRecord, setResolvedRecord]: any = useState(null);
  const [currentValue, setCurrentValue]: any = useState(undefined);
  const [searching, setSearching]: any = useState(false);

  const [valToSearch, setValToSearch]: any = useState('');
  const [debouncedValue, setDebouncedValue]: any = useState('');
  const hasMountedRef = useRef(false);

  const { onFetch, result, isSuccess, isLoading }: any = useOnFetch();

  const triggerSearch = useCallback(
    (qText: string) => {
      if (!normalizedEntity) return;
      const options = {
        q: qText,
        fields: searchFields,
      };
      setSearching(true);
      onFetch(() => request.search({ entity: normalizedEntity, options }));
    },
    [normalizedEntity, searchFields, onFetch]
  );

  const handleSelectChange = (newValue: any) => {
    if (newValue === 'redirectURL') {
      if (withRedirect) {
        navigate(urlToRedirect);
      }
      return;
    }

    if (newValue === undefined || newValue === null || newValue === '') {
      setCurrentValue(undefined);
      setResolvedRecord(null);
      setValToSearch('');
      onChange?.(undefined);
      return;
    }

    const resolved = newValue?.[outputValue] ?? newValue;
    const matched = mergedOptions.find(
      (opt: any) => (opt?.[outputValue] ?? opt) === resolved
    );
    if (matched && typeof matched === 'object') {
      setResolvedRecord(matched);
    }
    setCurrentValue(resolved);
    onChange?.(resolved);
  };

  const [, cancel]: any = useDebounce(
    () => {
      setDebouncedValue(valToSearch);
    },
    300,
    [valToSearch]
  );

  const formatLabels = (optionField: any) => {
    return displayLabels
      .map((x: any) => get(optionField, x))
      .filter((v: any) => v !== undefined && v !== null && v !== '')
      .join(' ');
  };

  useEffect(() => {
    hasMountedRef.current = true;
    triggerSearch(debouncedValue);
    return () => {
      cancel();
    };
  }, [debouncedValue, triggerSearch]);

  const onSearch = (searchText: string) => {
    setSearching(true);
    setValToSearch(searchText ?? '');
  };

  useEffect(() => {
    if (isSuccess && Array.isArray(result)) {
      setOptions(result);
    } else if (isSuccess === false && !isLoading) {
      if (Array.isArray(result)) {
        setOptions(result);
      }
    }
    if (!isLoading) {
      setSearching(false);
    }
  }, [isSuccess, isLoading, result]);

  useEffect(() => {
    let active = true;

    if (value === undefined || value === null || value === '') {
      setCurrentValue(undefined);
      setResolvedRecord(null);
      return;
    }

    if (typeof value === 'object') {
      const id = value?.[outputValue] ?? value?._id ?? value;
      setResolvedRecord(value);
      setCurrentValue(id);
      return;
    }

    setCurrentValue(value);

    // If an ID is already set (e.g. navigating back or editing a record) and it is not
    // in the current top-20 search results, read it by ID so its label is shown cleanly.
    const alreadyInOptions = selectOptions.some(
      (opt: any) => String(opt?.[outputValue] ?? opt) === String(value)
    );
    const alreadyResolved =
      resolvedRecord && String(resolvedRecord?.[outputValue] ?? resolvedRecord?._id) === String(value);

    if (!alreadyInOptions && !alreadyResolved && normalizedEntity && outputValue === '_id') {
      request.read({ entity: normalizedEntity, id: String(value) }).then((resp) => {
        if (active && resp?.success && resp.result && typeof resp.result === 'object') {
          setResolvedRecord(resp.result);
        }
      });
    }

    return () => {
      active = false;
    };
  }, [value, normalizedEntity, outputValue]);

  const mergedOptions = useMemo(() => {
    const base = Array.isArray(selectOptions) ? selectOptions : [];
    const visible = base.filter((opt: any) => opt?.enabled !== false);
    if (!resolvedRecord || typeof resolvedRecord !== 'object') return visible;
    const resolvedKey = String(resolvedRecord?.[outputValue] ?? resolvedRecord?._id ?? '');
    if (!resolvedKey) return visible;
    if (visible.some((opt: any) => String(opt?.[outputValue] ?? opt) === resolvedKey)) {
      return visible;
    }
    return [resolvedRecord, ...visible];
  }, [selectOptions, resolvedRecord, outputValue]);

  return (
    <Select
      loading={isLoading}
      showSearch
      allowClear={allowClear}
      placeholder={placeholder || translate('Search')}
      defaultActiveFirstOption={false}
      filterOption={false}
      notFoundContent={searching ? '... Searching' : <Empty />}
      value={currentValue}
      onSearch={onSearch}
      onOpenChange={(open) => {
        if (open) {
          triggerSearch(valToSearch);
        }
      }}
      onClear={() => {
        setCurrentValue(undefined);
        setResolvedRecord(null);
        setValToSearch('');
        setSearching(false);
        triggerSearch('');
      }}
      onChange={handleSelectChange}
      style={{ width: '100%', minWidth: '120px' }}
    >
      {mergedOptions.map((optionField: any) => {
        const optionVal = optionField?.[outputValue] ?? optionField;
        const optionLabel = formatLabels(optionField) || String(optionVal);
        return (
          <Select.Option key={String(optionVal)} value={optionVal} label={optionLabel}>
            {optionLabel}
          </Select.Option>
        );
      })}
      {withRedirect && <Select.Option value={addNewValue.value}>{addNewValue.label}</Select.Option>}
    </Select>
  );
}
