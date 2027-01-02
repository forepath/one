import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** The routes and what the areas add to them. */
const readRegistrations = (): string =>
  ['billing-console.routes.ts', ...readdirSync(join(__dirname, 'parts')).map((file) => join('parts', file))]
    .map((file) => readFileSync(join(__dirname, file), 'utf8').replace(/^import [\s\S]*? from '[^']+';$/gm, ''))
    .join('\n');
const STATE_DIR = join(__dirname, '../../../data-access-billing-console/src/lib/state');
/** Slices whose effects are registered by their contributor module instead of the console routes (contributor slices
 * live in their contributor folder, not in data-access). */
const REGISTERED_ELSEWHERE = new Set<string>();

function effectFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);

    if (statSync(path).isDirectory()) return REGISTERED_ELSEWHERE.has(entry) ? [] : effectFiles(path);

    return entry.endsWith('.effects.ts') ? [path] : [];
  });
}

describe('billing console effect registration', () => {
  it('registers every functional effect of the data-access slices (an unregistered effect silently drops its action)', () => {
    const registered = readRegistrations();
    const missing = effectFiles(STATE_DIR).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/export const (\w+\$) = createEffect/g)]
        .map((match) => match[1])
        .filter((name) => !new RegExp(`\\b${name.replace('$', '\\$')}[,\\s}]`).test(registered)),
    );

    expect(missing).toEqual([]);
  });

  it('registers every effect and state once (PreloadAllModules creates every route injector: a slice provided on two routes runs each action twice)', () => {
    const routes = readRegistrations();
    const count = (names: string[]) =>
      names.reduce<Record<string, number>>((acc, name) => ({ ...acc, [name]: (acc[name] ?? 0) + 1 }), {});
    const effects = count(
      [...routes.matchAll(/(?:provideEffects\(|effects: )\{([^}]*)\}/g)].flatMap((block) =>
        [...block[1].matchAll(/(\w+\$)/g)].map((m) => m[1]),
      ),
    );
    const states = count([...routes.matchAll(/provideState\('(\w+)'/g)].map((m) => m[1]));
    const constants = count([...routes.matchAll(/\.\.\.(\w+_STATE_PROVIDERS)\b/g)].map((m) => m[1]));

    expect(Object.entries(effects).filter(([, n]) => n > 1)).toEqual([]);
    expect(Object.entries(states).filter(([, n]) => n > 1)).toEqual([]);
    expect(Object.entries(constants).filter(([, n]) => n > 1)).toEqual([]);
  });
});
