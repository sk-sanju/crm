const fs = require('fs');
const path = require('path');
const pgOrm = require('@/db/pgOrm');

export interface RegisterModelsOptions {
  modelsDir?: string;
  logger?: (message: string) => void;
  getModelNames?: () => string[];
}

export interface RegisterModelsResult {
  filesLoaded: number;
  registeredModels: string[];
}

/**
 * Discovers, loads, and asserts registration of all model definitions under `modelsDir`
 * so misconfigured working directories or incomplete builds fail loudly at startup.
 */
export function registerModels(options: RegisterModelsOptions = {}): RegisterModelsResult {
  const modelsDir = options.modelsDir ?? path.join(__dirname, '..');
  const logger = options.logger ?? console.log;
  const getModelNames = options.getModelNames ?? (() => pgOrm.modelNames() as string[]);

  const modelFilesByBasename = new Map<string, string>();
  const modelFiles: string[] = fs
    .globSync('**/*.{js,ts}', {
      cwd: modelsDir,
      exclude: ['utils/**', '**/*.d.ts'],
    })
    .map((filePath: string) => path.resolve(modelsDir, filePath));

  for (const filePath of modelFiles) {
    const basename = path.basename(filePath, path.extname(filePath));
    const previous = modelFilesByBasename.get(basename);
    if (!previous || (!previous.endsWith('.ts') && filePath.endsWith('.ts'))) {
      modelFilesByBasename.set(basename, filePath);
    }
  }

  if (modelFilesByBasename.size === 0) {
    throw new Error(
      `No model files discovered in "${modelsDir}" (cwd="${process.cwd()}"). Check startup directory or build output.`
    );
  }

  for (const filePath of modelFilesByBasename.values()) {
    require(filePath);
  }

  const registeredModels = [...getModelNames()].sort();
  if (registeredModels.length === 0) {
    throw new Error(
      `Model discovery loaded ${modelFilesByBasename.size} file(s) from "${modelsDir}" (cwd="${process.cwd()}"), but no models were registered.`
    );
  }

  logger(`[models] Registered ${registeredModels.length} models: ${registeredModels.join(', ')}`);
  return {
    filesLoaded: modelFilesByBasename.size,
    registeredModels,
  };
}

module.exports = { registerModels };
