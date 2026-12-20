import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import { backendDir, require } from './load-source.mjs';
import { startApp, validWizardPayload } from './setup/helpers/app.mjs';
import {
  connect,
  coreModels,
  disconnect,
  resetDatabase,
  startPostgres,
} from './setup/helpers/pg.mjs';

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

let pg;
let app;
let models;

const STRONG_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';

function extractCookie(setCookieHeader, cookieName) {
  const values = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const raw of values) {
    if (raw.startsWith(`${cookieName}=`)) {
      return raw;
    }
  }
  return null;
}

function cookiePair(setCookieLine) {
  return setCookieLine ? setCookieLine.split(';')[0] : '';
}

before(async () => {
  process.env.JWT_SECRET = STRONG_SECRET;
  process.env.DATABASE = '';
  process.env.CORS_ORIGINS = 'https://app.example.com';
  process.env.FRONTEND_URL = 'https://app.example.com';
  process.env.PUBLIC_SERVER_FILE = 'https://api.example.com/';
  pg = await startPostgres();
  process.env.DATABASE_URL = pg.uri();
  await connect(pg.uri());
  models = coreModels();
  app = await startApp();
});

beforeEach(async () => {
  await resetDatabase();
});

after(async () => {
  await app.close();
  await disconnect();
  await pg.stop();
});

async function setupAndLogin({ remember = false } = {}) {
  const payload = validWizardPayload();
  const setupRes = await app.request('POST', '/api/setup', { body: payload });
  assert.equal(setupRes.status, 200, setupRes.text);

  const loginRes = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: payload.password, remember },
  });
  assert.equal(loginRes.status, 200, loginRes.text);
  const refreshCookie = extractCookie(loginRes.headers.getSetCookie(), 'crm_refresh');
  return { payload, loginRes, token: loginRes.body.result.token, refreshCookie };
}

test('invalid/expired JWTs, disabled users, and missing sessions return 401 without error leaks', async () => {
  const { payload, token } = await setupAndLogin();
  const admin = await models.Admin.findOne({ email: payload.email });

  for (const badToken of [
    'not-a-jwt',
    jwt.sign({ id: admin._id, sid: 's1' }, 'wrong-secret', { algorithm: 'HS256', issuer: 'crm-api', audience: 'crm-app' }),
    jwt.sign({ id: admin._id, sid: 's1' }, STRONG_SECRET, {
      algorithm: 'HS256',
      issuer: 'crm-api',
      audience: 'crm-app',
      expiresIn: -10,
    }),
  ]) {
    const res = await app.request('GET', '/api/setting/listAll', { token: badToken });
    assert.equal(res.status, 401);
    assert.equal(res.body.jwtExpired, true);
    assert.equal(res.body.error, undefined);
    assert.equal(res.body.controller, undefined);
  }

  // Verify access token lifetime is <= 15m even with remember=true
  const { token: rememberedToken, refreshCookie: longCookie } = await setupAndLogin({ remember: true }).catch(async () => {
    // Already installed; log in directly with remember=true
    const r = await app.request('POST', '/api/login', {
      body: { email: payload.email, password: payload.password, remember: true },
    });
    return {
      token: r.body.result.token,
      refreshCookie: extractCookie(r.headers.getSetCookie(), 'crm_refresh'),
    };
  });
  const decoded = jwt.decode(rememberedToken);
  assert.ok(decoded.exp - decoded.iat <= 15 * 60 + 5, `expected <= 15m access token, got ${decoded.exp - decoded.iat}s`);
  assert.ok(longCookie);
  assert.match(longCookie, /HttpOnly/i);
  assert.match(longCookie, /SameSite=Lax/i);
  assert.match(longCookie, /Max-Age=2592000/i);

  // Disabled user must be rejected with 401 even while holding an active token
  await models.Admin.findOneAndUpdate({ _id: admin._id }, { $set: { enabled: false } });
  const disabledRes = await app.request('GET', '/api/setting/listAll', { token });
  assert.equal(disabledRes.status, 401);
  assert.equal(disabledRes.body.jwtExpired, true);
});

test('refresh rotates httpOnly cookie, detects token reuse, and logout revokes immediately even with expired access JWT', async () => {
  const { token, refreshCookie } = await setupAndLogin({ remember: false });
  assert.ok(refreshCookie);
  assert.doesNotMatch(refreshCookie, /Max-Age=/i);

  // Refresh requires X-Requested-With / valid Origin CSRF guard
  const missingCsrf = await app.request('POST', '/api/auth/refresh', {
    headers: { Cookie: cookiePair(refreshCookie), Origin: 'https://evil.example' },
  });
  assert.equal(missingCsrf.status, 403);

  const rotated = await app.request('POST', '/api/auth/refresh', {
    headers: {
      Cookie: cookiePair(refreshCookie),
      Origin: 'https://app.example.com',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  assert.equal(rotated.status, 200, rotated.text);
  const newToken = rotated.body.result.token;
  const newRefreshCookie = extractCookie(rotated.headers.getSetCookie(), 'crm_refresh');
  assert.ok(newToken);
  assert.ok(newRefreshCookie);
  assert.notEqual(cookiePair(newRefreshCookie), cookiePair(refreshCookie));

  // Wait: verify new token works
  const okRes = await app.request('GET', '/api/setting/listAll', { token: newToken });
  assert.equal(okRes.status, 200);

  // Replaying old rotated refresh cookie must trigger reuse detection and revoke ALL sessions
  const replay = await app.request('POST', '/api/auth/refresh', {
    headers: {
      Cookie: cookiePair(refreshCookie),
      Origin: 'https://app.example.com',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  assert.equal(replay.status, 401);

  const afterReuse = await app.request('GET', '/api/setting/listAll', { token: newToken });
  assert.equal(afterReuse.status, 401);
  const afterReuseOld = await app.request('GET', '/api/setting/listAll', { token });
  assert.equal(afterReuseOld.status, 401);

  // Fresh login then logout via cookie ONLY (simulating expired access JWT / new tab)
  const freshLogin = await app.request('POST', '/api/login', {
    body: { email: validWizardPayload().email, password: validWizardPayload().password },
  });
  const t2 = freshLogin.body.result.token;
  const c2 = extractCookie(freshLogin.headers.getSetCookie(), 'crm_refresh');

  const logoutRes = await app.request('POST', '/api/logout', {
    headers: {
      Cookie: cookiePair(c2),
      Origin: 'https://app.example.com',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  assert.equal(logoutRes.status, 200);
  const clearedCookie = extractCookie(logoutRes.headers.getSetCookie(), 'crm_refresh');
  assert.ok(clearedCookie && /Expires=|Max-Age=0/i.test(clearedCookie));

  // Immediately revoked on access token as well
  const afterLogout = await app.request('GET', '/api/setting/listAll', { token: t2 });
  assert.equal(afterLogout.status, 401);
});

test('login returns uniform 401 across unknown email, wrong password, disabled user, and enforces lockout', async () => {
  const { payload } = await setupAndLogin();

  const unknown = await app.request('POST', '/api/login', {
    body: { email: 'nobody@example.com', password: payload.password },
  });
  const wrongPw = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: 'WrongPassword123' },
  });
  assert.equal(unknown.status, 401);
  assert.equal(wrongPw.status, 401);
  assert.equal(unknown.body.message, wrongPw.body.message);
  assert.equal(unknown.body.errorCode, wrongPw.body.errorCode);

  // Lock account after repeated wrong passwords (uniform 401 even when valid password tried during lock)
  for (let i = 0; i < 4; i += 1) {
    await app.request('POST', '/api/login', {
      body: { email: payload.email, password: 'WrongPassword123' },
    });
  }
  const lockedAttempt = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: payload.password },
  });
  assert.equal(lockedAttempt.status, 401);
  assert.equal(lockedAttempt.body.message, unknown.body.message);
});

test('login transparently rehashes legacy bcryptjs passwords to argon2id', async () => {
  const { payload } = await setupAndLogin();
  const admin = await models.Admin.findOne({ email: payload.email });
  const legacySalt = 'legacySalt12';
  const legacyHash = bcrypt.hashSync(legacySalt + payload.password);

  await models.AdminPassword.findOneAndUpdate(
    { user: admin._id },
    {
      $set: {
        password: legacyHash,
        salt: legacySalt,
        passwordAlgo: 'legacy_bcrypt',
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }
  );

  const loginRes = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: payload.password },
  });
  assert.equal(loginRes.status, 200, loginRes.text);

  const updated = await models.AdminPassword.findOne({ user: admin._id });
  assert.equal(updated.passwordAlgo, 'argon2id');
  assert.match(updated.password, /^\$argon2id\$/);
  assert.equal(await updated.validPassword(payload.password), true);
  assert.equal(await updated.validPassword('WrongPass123'), false);
});

test('forgetPassword & resetPassword: checks RESEND_API, avoids user enumeration/crashes, uses SPA URL, hashes reset tokens, expires, single-use, revokes sessions', async () => {
  const { payload, token } = await setupAndLogin();
  const admin = await models.Admin.findOne({ email: payload.email });

  // Without RESEND_API -> 503 for both known and unknown email
  delete process.env.RESEND_API;
  const noMailKnown = await app.request('POST', '/api/forgetpassword', { body: { email: payload.email } });
  const noMailUnknown = await app.request('POST', '/api/forgetpassword', { body: { email: 'missing@example.com' } });
  assert.equal(noMailKnown.status, 503);
  assert.equal(noMailUnknown.status, 503);

  // Stub Resend Emails.prototype.send for deterministic HTTP forget/reset test without network
  const { Resend } = require(resolve(backendDir, 'node_modules/resend'));
  const sampleClient = new Resend('re_test_dummy');
  const EmailsProto = Object.getPrototypeOf(sampleClient.emails);
  const originalSend = EmailsProto.send;
  const sentEmails = [];
  EmailsProto.send = async (payloadMail) => {
    sentEmails.push(payloadMail);
    return { data: { id: 'mock-email-id' }, error: null };
  };
  process.env.RESEND_API = 're_test_dummy';

  try {
    // Unknown email on forgetpassword -> uniform 200 (never 500 TypeError or 404 enumeration)
    const unknownForget = await app.request('POST', '/api/forgetpassword', {
      body: { email: 'unknown@example.com' },
    });
    assert.equal(unknownForget.status, 200, unknownForget.text);
    assert.equal(sentEmails.length, 0);

    // Known email on forgetpassword -> uniform 200, hashed token + 30m expiry stored, link uses FRONTEND_URL
    const knownForget = await app.request('POST', '/api/forgetpassword', {
      body: { email: payload.email },
    });
    assert.equal(knownForget.status, 200, knownForget.text);
    assert.equal(knownForget.body.message, unknownForget.body.message);
    assert.equal(sentEmails.length, 1);

    const emailHtml = sentEmails[0].html;
    const linkMatch = emailHtml.match(/href="(https:\/\/app\.example\.com\/resetpassword\/([^/]+)\/([^"]+))"/);
    assert.ok(linkMatch, `expected FRONTEND_URL reset link in email HTML, got: ${emailHtml}`);
    const [, , sentUserId, sentRawToken] = linkMatch;
    assert.equal(sentUserId, String(admin._id));

    const pwAfterForget = await models.AdminPassword.findOne({ user: admin._id });
    assert.equal(pwAfterForget.resetToken, null);
    assert.equal(pwAfterForget.resetTokenHash, crypto.createHash('sha256').update(sentRawToken).digest('hex'));
    assert.ok(Date.parse(pwAfterForget.resetTokenExpiresAt) > Date.now());

    // 1. Nonexistent userId on resetpassword returns 403 (never 500 TypeError)
    const missingUserReset = await app.request('POST', '/api/resetpassword', {
      body: {
        userId: '000000000000000000000000',
        resetToken: 'a'.repeat(64),
        password: 'NewPassword123',
      },
    });
    assert.ok([400, 403].includes(missingUserReset.status), `Expected 400/403, got ${missingUserReset.status}`);

    // 2. Weak password rejected with 400 before clearing token
    const weakReset = await app.request('POST', '/api/resetpassword', {
      body: { userId: sentUserId, resetToken: sentRawToken, password: 'short' },
    });
    assert.equal(weakReset.status, 400);

    // 3. Complete reset via the real token delivered in email and verify pre-reset session revoked
    const completeViaMail = await app.request('POST', '/api/resetpassword', {
      body: { userId: sentUserId, resetToken: sentRawToken, password: 'MailResetPass123' },
    });
    assert.equal(completeViaMail.status, 200, completeViaMail.text);

    const oldSessionCheck = await app.request('GET', '/api/setting/listAll', { token });
    assert.equal(oldSessionCheck.status, 401);

    // 4. Reusing the emailed token must fail (single-use)
    const reuseMailToken = await app.request('POST', '/api/resetpassword', {
      body: { userId: sentUserId, resetToken: sentRawToken, password: 'MailResetPass456' },
    });
    assert.equal(reuseMailToken.status, 403);

    // 5. Expired reset token check (30m TTL enforced)
    const expiredRaw = crypto.randomBytes(32).toString('hex');
    const expiredHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
    await models.AdminPassword.findOneAndUpdate(
      { user: admin._id },
      {
        $set: {
          resetTokenHash: expiredHash,
          resetTokenExpiresAt: new Date(Date.now() - 1000).toISOString(),
        },
      }
    );
    const expiredReset = await app.request('POST', '/api/resetpassword', {
      body: { userId: admin._id, resetToken: expiredRaw, password: 'NewPassword123' },
    });
    assert.equal(expiredReset.status, 403);

    const newLogin = await app.request('POST', '/api/login', {
      body: { email: payload.email, password: 'MailResetPass123' },
    });
    assert.equal(newLogin.status, 200);
  } finally {
    EmailsProto.send = originalSend;
  }

  // Test emailVerfication HTML escaping directly
  const { passwordVerfication } = require(resolve(backendDir, 'src/emailTemplate/emailVerfication.ts'));
  const html = passwordVerfication({
    name: '<script>alert(1)</script>',
    link: 'https://app.example.com/resetpassword/1/tok" onclick="evil()',
  });
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('onclick="evil()'), false);
  assert.match(html, /&lt;script&gt;/);
});

test('useAppSettings builds SPA base URL from FRONTEND_URL or CORS_ORIGINS rather than PUBLIC_SERVER_FILE', () => {
  const useAppSettings = require(resolve(backendDir, 'src/settings/useAppSettings.ts'));
  process.env.FRONTEND_URL = 'https://spa.example.com/';
  process.env.CORS_ORIGINS = 'https://other.example.com';
  process.env.PUBLIC_SERVER_FILE = 'https://api.example.com:8888/';
  assert.equal(useAppSettings().idurar_base_url, 'https://spa.example.com');

  delete process.env.FRONTEND_URL;
  assert.equal(useAppSettings().idurar_base_url, 'https://other.example.com');
});

test('updateProfilePassword verifies currentPassword, enforces policy, revokes other sessions, and password-update enforces self-access', async () => {
  const { payload, token: token1 } = await setupAndLogin();
  const secondLogin = await app.request('POST', '/api/login', {
    body: { email: payload.email, password: payload.password },
  });
  const token2 = secondLogin.body.result.token;

  // Missing currentPassword -> 400
  const missingCurrent = await app.request('PATCH', '/api/admin/profile/password', {
    token: token2,
    body: { password: 'NewPassword123', passwordCheck: 'NewPassword123' },
  });
  assert.equal(missingCurrent.status, 400);

  // Wrong currentPassword -> 403
  const wrongCurrent = await app.request('PATCH', '/api/admin/profile/password', {
    token: token2,
    body: {
      currentPassword: 'WrongPassword1',
      password: 'NewPassword123',
      passwordCheck: 'NewPassword123',
    },
  });
  assert.equal(wrongCurrent.status, 403);

  // Weak new password -> 400
  const weakNew = await app.request('PATCH', '/api/admin/profile/password', {
    token: token2,
    body: {
      currentPassword: payload.password,
      password: 'onlylowercaseletters',
      passwordCheck: 'onlylowercaseletters',
    },
  });
  assert.equal(weakNew.status, 400);

  // Valid update keeps token2 active while revoking token1
  const okUpdate = await app.request('PATCH', '/api/admin/profile/password', {
    token: token2,
    body: {
      currentPassword: payload.password,
      password: 'NewPassword123',
      passwordCheck: 'NewPassword123',
    },
  });
  assert.equal(okUpdate.status, 200, okUpdate.text);

  assert.equal((await app.request('GET', '/api/setting/listAll', { token: token1 })).status, 401);
  assert.equal((await app.request('GET', '/api/setting/listAll', { token: token2 })).status, 200);

  // Cannot update password for another user ID
  const wrongTarget = await app.request('PATCH', '/api/admin/password-update/000000000000000000000000', {
    token: token2,
    body: { password: 'AnotherPassword123' },
  });
  assert.equal(wrongTarget.status, 403);
});
