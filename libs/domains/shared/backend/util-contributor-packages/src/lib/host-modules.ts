import { createRequire, registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Libraries of the application by package name, for example the host API. */
export type HostModules = Readonly<Record<string, object>>;

export interface HostModulesOptions {
  /** Libraries that are part of the bundle of the application. */
  modules: HostModules;
  /** Packages that exist once in the application, for example `typeorm`. `@nestjs/` stands for all of a scope. */
  packages: readonly string[];
  appRoot: string;
  /** Only code below this folder gets the copies of the application. */
  pluginPath: string;
}

const STORE = Symbol.for('forepath.host-modules');
const ADDRESS = /^forepath-host-(require|import):(.+)$/;

type Store = { [STORE]?: HostModules };

function sourceOf(format: string, name: string): string {
  const copy = `globalThis[Symbol.for('forepath.host-modules')][${JSON.stringify(name)}]`;

  if (format === 'require') return `module.exports = ${copy};`;

  const names = Object.keys((globalThis as Store)[STORE]?.[name] ?? {}).filter((key) => key !== 'default');

  return [
    `const copy = ${copy};`,
    'export default copy;',
    ...names.map((key, index) => `const e${index} = copy[${JSON.stringify(key)}]; export { e${index} as ${key} };`),
  ].join('\n');
}

const isShared = (specifier: string, packages: readonly string[]): boolean =>
  packages.some((name) =>
    name.endsWith('/') ? specifier.startsWith(name) : specifier === name || specifier.startsWith(`${name}/`),
  );

/**
 * Gives packages from outside the copies of the application. With a second copy, Nest would not recognise services and
 * TypeORM would not recognise tables. Returns a function that takes it back.
 */
export function shareHostModules({ modules, packages, appRoot, pluginPath }: HostModulesOptions): () => void {
  (globalThis as Store)[STORE] = { ...modules };

  const plugins = `${pathToFileURL(resolve(pluginPath)).href}/`;
  const requireFromApp = createRequire(resolve(appRoot, 'package.json'));
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (!context.parentURL?.startsWith(plugins)) return next(specifier, context);

      if (Object.hasOwn(modules, specifier)) {
        const format = context.conditions.includes('import') ? 'import' : 'require';

        return { url: `forepath-host-${format}:${specifier}`, shortCircuit: true };
      }

      return isShared(specifier, packages)
        ? { url: pathToFileURL(requireFromApp.resolve(specifier)).href, shortCircuit: true }
        : next(specifier, context);
    },
    load(url, context, next) {
      const [, format, name] = ADDRESS.exec(url) ?? [];

      return format && name
        ? { format: format === 'require' ? 'commonjs' : 'module', source: sourceOf(format, name), shortCircuit: true }
        : next(url, context);
    },
  });

  return () => hooks.deregister();
}
