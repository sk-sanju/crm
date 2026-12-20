export interface DetectedImageFormat {
  ext: '.png' | '.jpg' | '.gif' | '.webp';
  mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const GIF87_MAGIC = Buffer.from('GIF87a', 'ascii');
const GIF89_MAGIC = Buffer.from('GIF89a', 'ascii');

export function detectImageFormat(buffer: Buffer | undefined | null): DetectedImageFormat | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  if (buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return { ext: '.png', mime: 'image/png' };
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }

  const head6 = buffer.subarray(0, 6);
  if (head6.equals(GIF87_MAGIC) || head6.equals(GIF89_MAGIC)) {
    return { ext: '.gif', mime: 'image/gif' };
  }

  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }

  return null;
}

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

export function mimeForImageExtension(ext: string): string | null {
  return EXT_TO_MIME[String(ext || '').toLowerCase()] ?? null;
}
