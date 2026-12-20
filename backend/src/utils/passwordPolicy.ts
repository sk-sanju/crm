const Joi = require('joi');

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export const passwordJoiSchema = Joi.string()
  .min(MIN_PASSWORD_LENGTH)
  .max(MAX_PASSWORD_LENGTH)
  .pattern(/[a-z]/, 'lowercase letter')
  .pattern(/[0-9]/, 'digit')
  .required()
  .messages({
    'string.base': 'Password must be a string.',
    'string.empty': 'Password is required.',
    'string.min': `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    'string.max': `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`,
    'string.pattern.name': 'Password must include at least one {#name}.',
    'any.required': 'Password is required.',
  });

/**
 * Validates password complexity on every password creation, change, reset, or CLI setup path.
 * Returns null if valid or a safe human-readable error message.
 */
export function validatePasswordStrength(password: unknown): string | null {
  const { error } = passwordJoiSchema.validate(password);
  return error ? error.message : null;
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  passwordJoiSchema,
  validatePasswordStrength,
};
