import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { backendDir } from '../../load-source.mjs';

const settingsDir = resolve(backendDir, 'src/setup/defaultSettings');

// Reads the seed files straight from disk (independently of the installer under test).
const readSeedSettings = () =>
  globSync('**/*.json', { cwd: settingsDir })
    .map((file) => resolve(settingsDir, file))
    .sort()
    .flatMap((file) => JSON.parse(readFileSync(file, 'utf8')));

export { settingsDir, readSeedSettings };
