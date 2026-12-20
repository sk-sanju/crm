import { Schema, model } from '@/db/pgOrm';

const argon2 = require('argon2');
const bcrypt = require('bcryptjs');

export interface AuthSessionRecord {
  sid: string;
  tokenHash: string;
  remember: boolean;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

export interface IAdminPassword {
  _id?: string;
  removed?: boolean;
  user: string | { _id: string };
  password: string;
  salt?: string;
  passwordAlgo?: 'legacy_bcrypt' | 'argon2id';
  emailToken?: string | null;
  resetToken?: string | null;
  resetTokenHash?: string | null;
  resetTokenExpiresAt?: Date | string | null;
  emailVerified?: boolean;
  authType?: string;
  failedLoginAttempts?: number;
  lockedUntil?: Date | string | null;
  sessions?: AuthSessionRecord[];
  loggedSessions?: string[];
}

const AdminPasswordSchema = new Schema({
  removed: {
    type: Boolean,
    default: false,
  },
  user: { type: Schema.ObjectId, ref: 'Admin', required: true, unique: true },
  password: {
    type: String,
    required: true,
  },
  salt: {
    type: String,
    default: '',
  },
  passwordAlgo: {
    type: String,
    enum: ['legacy_bcrypt', 'argon2id'],
    default: 'argon2id',
  },
  emailToken: String,
  resetToken: String,
  resetTokenHash: String,
  resetTokenExpiresAt: Date,
  emailVerified: {
    type: Boolean,
    default: false,
  },
  authType: {
    type: String,
    default: 'email',
  },
  failedLoginAttempts: {
    type: Number,
    default: 0,
  },
  lockedUntil: Date,
  sessions: {
    type: [Schema.Types.Mixed],
    default: [],
  },
  loggedSessions: {
    type: [String],
    default: [],
  },
});

AdminPasswordSchema.methods.generateHash = async function (
  plainOrSalt: string,
  maybePlain?: string
): Promise<string> {
  const plainPassword = maybePlain !== undefined ? maybePlain : plainOrSalt;
  return argon2.hash(plainPassword, { type: argon2.argon2id });
};

AdminPasswordSchema.methods.validPassword = async function (
  plainOrSalt: string,
  maybePlain?: string
): Promise<boolean> {
  const self = this as unknown as IAdminPassword;
  const plainPassword = maybePlain !== undefined ? maybePlain : plainOrSalt;
  if (!self.password || typeof plainPassword !== 'string') {
    return false;
  }

  const isLegacyBcrypt =
    self.passwordAlgo === 'legacy_bcrypt' || !String(self.password).startsWith('$argon2');
  if (isLegacyBcrypt) {
    return bcrypt.compare((self.salt || '') + plainPassword, self.password);
  }

  try {
    return await argon2.verify(self.password, plainPassword);
  } catch {
    return false;
  }
};

const AdminPassword = model<IAdminPassword>('AdminPassword', AdminPasswordSchema);
module.exports = AdminPassword;

export {};
