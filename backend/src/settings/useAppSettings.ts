const { getAllowedCorsOrigins } = require('@/config/cors');

const useAppSettings = () => {
  const frontendCandidate =
    process.env.FRONTEND_URL || getAllowedCorsOrigins(process.env)[0] || 'http://localhost:3000';
  const normalizedBaseUrl = String(frontendCandidate).trim().replace(/\/+$/, '');

  return {
    idurar_app_email: process.env.RESEND_FROM_EMAIL || 'noreply@xenotrix.com',
    idurar_base_url: normalizedBaseUrl || 'http://localhost:3000',
  };
};

module.exports = useAppSettings;

export {};
