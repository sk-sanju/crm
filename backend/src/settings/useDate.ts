import type { AppSettings } from '@shared/settings';

const useDate = ({ settings }: { settings: AppSettings }): { dateFormat: string | undefined } => {
  const dateFormat = settings.xeno_app_date_format;

  return {
    dateFormat,
  };
};

module.exports = useDate;

export {};
