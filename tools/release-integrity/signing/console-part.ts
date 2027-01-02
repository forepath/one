import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

import { transformAsync } from '@babel/core';
import {
  HOST_LIBRARY_NAME,
  SHARED_CONSOLE_PACKAGES,
  SHARED_MODULES_SLOT,
} from '@forepath/shared/shared/util-contributor-contract';
import {
  CONSOLE_PART_FOLDER,
  CONSOLE_PART_LANGUAGE,
  type ConsolePart,
} from '@forepath/shared/shared/util-release-signing';
import { build, type Plugin } from 'esbuild';

interface AngularTools {
  linker: typeof import('@angular/compiler-cli/linker/babel');
  localize: typeof import('@angular/localize/tools');
  files: InstanceType<(typeof import('@angular/compiler-cli/private/localize'))['NodeJSFileSystem']>;
}

export interface ConsolePartOptions {
  /** Folder of the built console library. */
  from: string;
  /** Folder of the package. */
  out: string;
}

/** `messages.<language>.xlf`, next to the code of the library. Without them, the texts stay English. */
const TRANSLATIONS_FOLDER = 'src/i18n';
const isFromConsole = (name: string): boolean => SHARED_CONSOLE_PACKAGES.includes(name) || HOST_LIBRARY_NAME.test(name);

async function loadAngularTools(): Promise<AngularTools> {
  const [linker, localize, { NodeJSFileSystem }] = await Promise.all([
    import('@angular/compiler-cli/linker/babel'),
    import('@angular/localize/tools'),
    import('@angular/compiler-cli/private/localize'),
  ]);

  return { linker, localize, files: new NodeJSFileSystem() };
}

/** Angular, the component library and the host interfaces come from the console, so that they exist only once. */
const fromConsole: Plugin = {
  name: 'from-console',
  setup: ({ onLoad, onResolve }) => {
    onResolve({ filter: /^[^./]/ }, ({ path }) => (isFromConsole(path) ? { path, namespace: 'console' } : undefined));
    onLoad({ filter: /.*/, namespace: 'console' }, ({ path }) => ({
      contents: `
        const modules = globalThis[Symbol.for(${JSON.stringify(SHARED_MODULES_SLOT)})] ?? {};
        if (!modules[${JSON.stringify(path)}]) throw new Error(${JSON.stringify(`this console does not offer "${path}"`)});
        module.exports = modules[${JSON.stringify(path)}];`,
    }));
  },
};

/** Libraries are published in a neutral form. The linker turns it into code for the Angular version of this workspace. */
function linkAngular({ linker, files }: AngularTools): Plugin {
  const logger = { level: 1, debug: () => undefined, info: () => undefined, warn: console.warn, error: console.error };

  return {
    name: 'link-angular',
    setup: ({ onLoad }) =>
      onLoad({ filter: /\.m?js$/ }, async ({ path }) => {
        const code = readFileSync(path, 'utf8');

        if (!code.includes('ɵɵngDeclare')) return undefined;

        const linked = await transformAsync(code, {
          filename: path,
          compact: false,
          configFile: false,
          babelrc: false,
          plugins: [linker.createEs2015LinkerPlugin({ fileSystem: files, logger, linkerJitMode: false })],
        });

        return { contents: linked?.code ?? '', loader: 'js' };
      }),
  };
}

function readTranslations({ localize }: AngularTools, folder: string): Map<string, object> {
  const translations = new Map<string, object>([[CONSOLE_PART_LANGUAGE, {}]]);

  for (const file of existsSync(folder) ? readdirSync(folder) : []) {
    const language = /^messages\.([a-zA-Z-]+)\.xlf$/.exec(file)?.[1];

    if (!language) continue;

    const path = join(folder, file);
    const content = readFileSync(path, 'utf8');
    const parser = new localize.Xliff1TranslationParser();
    const analysis = parser.analyze(path, content);

    if (!analysis.canParse) throw new Error(analysis.diagnostics.formatDiagnostics(`${path} is not valid`));

    const bundle = parser.parse(path, content, analysis.hint);

    if (bundle.diagnostics.hasErrors) throw new Error(bundle.diagnostics.formatDiagnostics(`${path} is not valid`));

    translations.set(language, bundle.translations);
  }

  return translations;
}

/** Puts the texts of a language into the code. The console is built in the same way, one build per language. */
async function translate({ localize }: AngularTools, code: string, language: string, texts: object): Promise<string> {
  if (!code.includes('$localize')) return code;

  const diagnostics = new localize.Diagnostics();
  const result = await transformAsync(code, {
    compact: true,
    configFile: false,
    babelrc: false,
    plugins: [
      localize.makeLocalePlugin(language),
      localize.makeEs2015TranslatePlugin(diagnostics, texts as never, {
        missingTranslation: language === CONSOLE_PART_LANGUAGE ? 'ignore' : 'warning',
      }),
    ],
  });

  if (diagnostics.hasErrors) throw new Error(diagnostics.formatDiagnostics(`the texts in "${language}" are not valid`));

  return result?.code ?? code;
}

/** The generated entry of an Angular library only hands on named exports. The contributor is the default export. */
function entryOf(from: string): string {
  const { module } = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')) as { module?: string };
  const entry = join(from, dirname(module ?? ''), 'index.js');

  if (!existsSync(entry)) throw new Error(`${from} is not a built console library`);

  return entry;
}

/** Turns a built console library into files that a running console can load, one folder per language. */
export async function packConsolePart({ from, out }: ConsolePartOptions): Promise<ConsolePart> {
  const tools = await loadAngularTools();
  const { outputFiles } = await build({
    entryPoints: { index: entryOf(from) },
    outdir: 'out',
    bundle: true,
    splitting: true,
    write: false,
    minify: true,
    platform: 'browser',
    target: 'es2022',
    format: 'esm',
    chunkNames: '[name]-[hash]',
    logLevel: 'error',
    plugins: [fromConsole, linkAngular(tools)],
  });
  const texts = readTranslations(tools, join(from, TRANSLATIONS_FOLDER));

  for (const [language, messages] of texts) {
    const folder = join(out, CONSOLE_PART_FOLDER, language);

    mkdirSync(folder, { recursive: true });

    for (const { path, text } of outputFiles) {
      writeFileSync(
        join(folder, path.slice(resolve('out').length + 1)),
        await translate(tools, text, language, messages),
      );
    }
  }

  const { version } = createRequire(resolve('package.json'))('@angular/core/package.json') as { version: string };

  return { angular: version.split('.', 2).join('.'), languages: [...texts.keys()].sort() };
}
