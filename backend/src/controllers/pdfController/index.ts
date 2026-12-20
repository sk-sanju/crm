const pug = require('pug');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn, execFileSync } = require('child_process');
const dayjs = require('dayjs');

const formatTemplateDate = (input?: string | Date | null) => ({
  format: (fmt: string) => {
    if (!input) return '';
    const parsed = dayjs(input);
    return parsed.isValid() ? parsed.format(fmt) : '';
  },
});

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

async function renderPdfWithChrome(
  chrome: string,
  absoluteHtml: string,
  absoluteTarget: string
): Promise<void> {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'idurar-chrome-'));
  const fileUrl = pathToFileURL(absoluteHtml).href;
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    `--user-data-dir=${userDataDir}`,
    '--no-pdf-header-footer',
    `--print-to-pdf=${absoluteTarget}`,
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
      }, 30000);

      child.on('exit', (code: number | null) => {
        clearTimeout(timer);
        if (timedOut) return;
        if (code && code !== 0 && !fs.existsSync(absoluteTarget)) {
          const detail = stderr.trim();
          reject(new Error(detail ? `Chrome exited with code ${code}: ${detail}` : `Chrome exited with code ${code}.`));
          return;
        }
        resolve();
      });

      child.on('error', (error: unknown) => {
        clearTimeout(timer);
        if (!timedOut) reject(error);
      });
    });

    if (!fs.existsSync(absoluteTarget)) {
      throw new Error('PDF file was not generated.');
    }
  } finally {
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

const { loadSettings } = require('@/middlewares/settings');
const useLanguage = require('@/locale/useLanguage');
const { useMoney, useDate } = require('@/settings');
const { loadBackendEnv } = require('@/config/env');

const pugFiles = ['invoice', 'offer', 'quote', 'payment'];

loadBackendEnv(path.join(__dirname, '..', '..', '..'));

module.exports.findChrome = findChrome;

module.exports.generatePdf = async (
  modelName: string,
  info: { filename?: string; format?: string; targetLocation: string } = {
    filename: 'pdf_file',
    format: 'A5',
    targetLocation: '',
  },
  result: unknown,
  callback?: () => Promise<unknown> | unknown
) => {
  const { targetLocation } = info;
  console.log('generatePdf start', targetLocation, new Date().toISOString());

  if (!pugFiles.includes(modelName.toLowerCase())) {
    throw new Error(`No PDF template configured for '${modelName}'.`);
  }

  // if PDF already exists, then delete it and create a new PDF
  if (fs.existsSync(targetLocation)) {
    fs.unlinkSync(targetLocation);
  }

  const settings = await loadSettings();
  const selectedLang = settings['idurar_app_language'];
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

  const rawPublicBase =
    process.env.PUBLIC_SERVER_FILE || `http://localhost:${process.env.PORT || 8888}/`;
  const normalizedPublicBase = rawPublicBase.replace(/\/+$/, '');
  settings.public_server_file = `${normalizedPublicBase}/`;

  // Support both legacy local paths and absolute img402 (or other) URLs
  if (settings.company_logo && !/^https?:\/\//i.test(String(settings.company_logo))) {
    const logoPath = String(settings.company_logo).replace(/^\/+/, '');
    settings.company_logo = `${normalizedPublicBase}/${logoPath}`;
  }

  const htmlContent = pug.renderFile(path.join(__dirname, '../../pdf', modelName + '.pug'), {
    model: result,
    settings,
    translate,
    dateFormat: dateFormat || 'DD/MM/YYYY',
    moneyFormatter,
    moment: formatTemplateDate,
  });

  const chrome = findChrome();
  if (!chrome) {
    throw new Error(
      'No Chrome/Chromium/Edge binary found for PDF generation. Set CHROME_BIN in backend/.env.'
    );
  }

  const absoluteTarget = path.resolve(targetLocation);
  const absoluteHtml = absoluteTarget.replace(/\.pdf$/i, '.html');
  fs.mkdirSync(path.dirname(absoluteTarget), { recursive: true });

  try {
    fs.writeFileSync(absoluteHtml, htmlContent, 'utf8');
    await renderPdfWithChrome(chrome, absoluteHtml, absoluteTarget);
  } finally {
    try {
      if (fs.existsSync(absoluteHtml)) {
        fs.unlinkSync(absoluteHtml);
      }
    } catch {
      // ignore cleanup errors
    }
  }

  if (callback) await callback();
};

export {};
