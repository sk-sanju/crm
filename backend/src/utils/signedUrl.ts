import crypto from 'node:crypto';

function getDownloadHmacKey(): Buffer {
  const secret = String(process.env.JWT_SECRET || '').trim();
  if (!secret) {
    throw new Error('JWT_SECRET is required to sign or verify download URLs.');
  }
  return crypto.createHmac('sha256', secret).update('xeno-download-url-v1').digest();
}

export function signDownloadParams(directory: string, id: string, expUnixSeconds: number): string {
  const payload = `${directory.toLowerCase()}:${id}:${expUnixSeconds}`;
  return crypto.createHmac('sha256', getDownloadHmacKey()).update(payload).digest('hex');
}

export function createSignedDownloadUrl(
  directory: string,
  id: string,
  options: { expiresInSeconds?: number } = {}
): string {
  const dir = directory.toLowerCase();
  const ttl = options.expiresInSeconds ?? 300;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const sig = signDownloadParams(dir, id, exp);
  return `/download/${dir}/${dir}-${id}.pdf?exp=${exp}&sig=${sig}`;
}

export function verifySignedDownloadParams(
  directory: string,
  id: string,
  query: { exp?: unknown; sig?: unknown }
): boolean {
  const expRaw = String(query?.exp ?? '').trim();
  const sigRaw = String(query?.sig ?? '').trim().toLowerCase();
  if (!/^\d{1,12}$/.test(expRaw) || !/^[a-f0-9]{64}$/.test(sigRaw)) {
    return false;
  }

  const exp = Number(expRaw);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(exp) || exp <= nowSeconds) {
    return false;
  }

  let expectedHex: string;
  try {
    expectedHex = signDownloadParams(directory, id, exp);
  } catch {
    return false;
  }

  const actualBuf = Buffer.from(sigRaw, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}
