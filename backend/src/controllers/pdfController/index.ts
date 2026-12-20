const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn, execFileSync } = require('node:child_process');
const dayjs = require('dayjs');
const pug = require('pug');

const {
  ALLOWED_UPLOAD_DIRECTORIES,
  getBundledUploadsRoot,
  getUploadsRoot,
} = require('@/config/storage');
const { loadBackendEnv } = require('@/config/env');
const useLanguage = require('@/locale/useLanguage');
const { loadSettings } = require('@/middlewares/settings');
const { useDate, useMoney } = require('@/settings');
const { isPathInside } = require('@/utils/is-path-inside');
const { detectImageFormat } = require('@/utils/magicBytes');

const MAX_CONCURRENT_PDF_RENDERS = 2;
const RENDER_TIMEOUT_MS = 30_000;
const QUEUE_TIMEOUT_MS = 45_000;
const SAFE_IMAGE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(png|jpe?g|gif|webp)$/i;

const pugFiles = ['invoice', 'offer', 'quote', 'payment'];
const waitQueue: Array<() => void> = [];
let activeRenders = 0;
const inFlightTargets = new Map<string, Promise<void>>();

const formatTemplateDate = (input?: string | Date | null) => ({
  format: (fmt: string) => {
    if (!input) return '';
    const parsed = dayjs(input);
    return parsed.isValid() ? parsed.format(fmt) : '';
  },
});

async function withRenderSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeRenders >= MAX_CONCURRENT_PDF_RENDERS) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waitQueue.indexOf(releaseAndContinue);
        if (idx >= 0) waitQueue.splice(idx, 1);
        reject(new Error('PDF renderer queue timed out.'));
      }, QUEUE_TIMEOUT_MS);

      const releaseAndContinue = () => {
        clearTimeout(timer);
        resolve();
      };
      waitQueue.push(releaseAndContinue);
    });
  }

  activeRenders += 1;
  try {
    return await task();
  } finally {
    activeRenders -= 1;
    const nextWaiter = waitQueue.shift();
    if (nextWaiter) nextWaiter();
  }
}

function findChrome(): string | null {
  const envCandidates = [
    process.env.CHROME_BIN,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.GOOGLE_CHROME_BIN,
  ];
  for (const candidate of envCandidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }

  const platformCandidates: string[] = [];
  if (process.platform === 'win32') {
    const roots = [
      process.env.PROGRAMFILES,
      process.env['PROGRAMFILES(X86)'],
      process.env.LOCALAPPDATA,
    ].filter((dir): dir is string => Boolean(dir));
    const relPaths = [
      'Google\\Chrome\\Application\\chrome.exe',
      'Chromium\\Application\\chrome.exe',
      'Microsoft\\Edge\\Application\\msedge.exe',
    ];
    for (const root of roots) {
      for (const rel of relPaths) {
        platformCandidates.push(path.join(root, rel));
      }
    }
  } else if (process.platform === 'darwin') {
    platformCandidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    );
  }

  for (const candidate of platformCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const locator = process.platform === 'win32' ? 'where' : 'which';
  const names = [
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
    'chrome',
    'msedge',
  ];
  for (const name of names) {
    try {
      const output = execFileSync(locator, [name], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const resolved = output
        .split(/\r?\n/)
        .map((line: string) => line.trim())
        .find((line: string) => Boolean(line) && fs.existsSync(line));
      if (resolved) return resolved;
    } catch {
      // ignore
    }
  }

  return null;
}

function resolveLocalLogoDataUri(rawLogo: unknown): string {
  if (typeof rawLogo !== 'string') return '';
  let candidate = rawLogo.trim().replace(/\\/g, '/');
  if (!candidate) return '';

  if (/^https?:\/\//i.test(candidate)) {
    const allowedPublicBase = String(process.env.PUBLIC_SERVER_FILE || '').trim();
    if (!allowedPublicBase) return '';
    try {
      const logoUrl = new URL(candidate);
      const baseUrl = new URL(allowedPublicBase);
      if (logoUrl.origin !== baseUrl.origin) {
        return '';
      }
      candidate = logoUrl.pathname;
    } catch {
      return '';
    }
  }

  const normalized = candidate.replace(/^\/+/, '');
  if (!normalized.startsWith('public/uploads/')) {
    return '';
  }

  const segments = normalized.slice('public/uploads/'.length).split('/');
  if (segments.length !== 2) {
    return '';
  }
  const [directory, filename] = segments;
  if (!ALLOWED_UPLOAD_DIRECTORIES.has(directory) || !SAFE_IMAGE_FILENAME_RE.test(filename)) {
    return '';
  }

  for (const root of [getUploadsRoot(), getBundledUploadsRoot()]) {
    const resolvedRoot = path.resolve(root);
    const filePath = path.resolve(resolvedRoot, directory, filename);
    if (!isPathInside(filePath, resolvedRoot) || !fs.existsSync(filePath)) {
      continue;
    }
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 2 * 1024 * 1024) {
      continue;
    }
    const bytes = fs.readFileSync(filePath);
    const detected = detectImageFormat(bytes);
    if (!detected) {
      continue;
    }
    return `data:${detected.mime};base64,${bytes.toString('base64')}`;
  }

  return '';
}

async function renderPdfWithChrome(
  chrome: string,
  absoluteHtml: string,
  absoluteTarget: string
): Promise<void> {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-chrome-'));
  const targetDir = path.dirname(absoluteTarget);
  const stagedTarget = path.join(targetDir, `.${path.basename(absoluteTarget)}.${crypto.randomUUID()}.tmp`);
  const fileUrl = pathToFileURL(absoluteHtml).href;
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-javascript',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--proxy-server=http://127.0.0.1:0',
    '--proxy-bypass-list=<-loopback>',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    `--user-data-dir=${userDataDir}`,
    '--no-pdf-header-footer',
    `--print-to-pdf=${stagedTarget}`,
    fileUrl,
  ];

  try {
    await new Promise<void>((resolve, reject) => {
      let stderr = '';
      let timedOut = false;
      const child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });

      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length < 4096) {
          stderr += chunk.toString('utf8');
        }
      });

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        reject(new Error('PDF generation timed out after 30s.'));
      }, RENDER_TIMEOUT_MS);

      child.on('exit', (code: number | null) => {
        clearTimeout(timer);
        if (timedOut) return;
        if (code && code !== 0 && !fs.existsSync(stagedTarget)) {
          const detail = stderr.trim();
          reject(
            new Error(
              detail ? `Chrome exited with code ${code}: ${detail}` : `Chrome exited with code ${code}.`
            )
          );
          return;
        }
        resolve();
      });

      child.on('error', (error: unknown) => {
        clearTimeout(timer);
        if (!timedOut) reject(error);
      });
    });

    if (!fs.existsSync(stagedTarget)) {
      throw new Error('PDF file was not generated.');
    }

    fs.renameSync(stagedTarget, absoluteTarget);
  } finally {
    try {
      if (fs.existsSync(stagedTarget)) {
        fs.unlinkSync(stagedTarget);
      }
    } catch {
      // ignore cleanup errors
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

loadBackendEnv(path.join(__dirname, '..', '..'));

module.exports.findChrome = findChrome;
module.exports.resolveLocalLogoDataUri = resolveLocalLogoDataUri;

module.exports.generatePdf = async (
  modelName: string,
  info: { filename?: string; format?: string; targetLocation: string } = {
    filename: 'pdf_file',
    format: 'A4',
    targetLocation: '',
  },
  result: unknown,
  callback?: () => Promise<unknown> | unknown
) => {
  const { targetLocation } = info;
  const lowerModel = modelName.toLowerCase();
  if (!pugFiles.includes(lowerModel)) {
    throw new Error(`No PDF template configured for '${modelName}'.`);
  }

  const chrome = findChrome();
  if (!chrome) {
    throw new Error(
      'No Chrome/Chromium/Edge binary found for PDF generation. Set CHROME_BIN in backend/.env.'
    );
  }

  const absoluteTarget = path.resolve(targetLocation);
  const existingFlight = inFlightTargets.get(absoluteTarget);
  if (existingFlight) {
    await existingFlight;
    if (callback) await callback();
    return;
  }

  const renderTask = (async () => {
    const settings = await loadSettings();
    const selectedLang = settings['xeno_app_language'];
    const translate = useLanguage({ selectedLang });

    const {
      currency_symbol,
      currency_position,
      decimal_sep,
      thousand_sep,
      cent_precision,
      zero_format,
    } = settings;

    const { moneyFormatter } = useMoney({
      settings: {
        currency_symbol,
        currency_position,
        decimal_sep,
        thousand_sep,
        cent_precision,
        zero_format,
      },
    });
    const { dateFormat } = useDate({ settings });

    // Embed local logo as data URI; never forward arbitrary remote URLs into headless Chrome.
    settings.company_logo = resolveLocalLogoDataUri(settings.company_logo);

    const htmlContent = pug.renderFile(path.join(__dirname, '../../pdf', `${modelName}.pug`), {
      model: result,
      settings,
      translate,
      dateFormat: dateFormat || 'DD/MM/YYYY',
      moneyFormatter,
      moment: formatTemplateDate,
    });

    const htmlTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-pdf-html-'));
    const absoluteHtml = path.join(htmlTempDir, `${lowerModel}.html`);
    fs.mkdirSync(path.dirname(absoluteTarget), { recursive: true });

    try {
      fs.writeFileSync(absoluteHtml, htmlContent, 'utf8');
      await withRenderSlot(() => renderPdfWithChrome(chrome, absoluteHtml, absoluteTarget));
    } finally {
      try {
        fs.rmSync(htmlTempDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  })();

  inFlightTargets.set(absoluteTarget, renderTask);
  try {
    await renderTask;
  } finally {
    inFlightTargets.delete(absoluteTarget);
  }

  if (callback) await callback();
};

export {};
