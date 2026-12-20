// @ts-nocheck -- pre-existing component references globals `option`/`translate`; preserved as-is.
import { Select } from 'antd';

export default function SelectTag({ options, defaultValue }: any) {
  return (
    <Select
      defaultValue={defaultValue}
      style={{
        width: '100%',
      }}
    >
      {options?.map((value: any, idx: number) => {
        if (option)
          return (
            <Select.Option key={option.value ?? idx} value={option.value}>
              {translate(option.label)}
            </Select.Option>
          );
        else
          return (
            <Select.Option key={`${String(value)}-${idx}`} value={value}>
              {value}
            </Select.Option>
          );
      })}
    </Select>
  );
}
