const useAppSettings = () => {
  let settings: Record<string, string> = {};
  settings['idurar_app_email'] = 'noreply@xenotrix.com';
  settings['idurar_base_url'] = process.env.PUBLIC_SERVER_FILE || 'http://localhost:3000';
  return settings;
};

module.exports = useAppSettings;

export {};
