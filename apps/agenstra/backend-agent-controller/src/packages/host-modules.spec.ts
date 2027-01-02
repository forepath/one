import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { HOST_MODULES } from './host-modules';

describe('HOST_MODULES', () => {
  it('contains everything that our own contributors use, so that others can do the same', () => {
    const libraries = join(__dirname, '../../../../../libs/domains');
    const used = globSync('{agenstra,shared}/contributors/*/{backend,controller}/src/**/*.ts', { cwd: libraries })
      .filter((file) => !/\.(spec|testing)\.ts$/.test(file))
      .flatMap((file) => [
        ...readFileSync(join(libraries, file), 'utf8').matchAll(/from '(@(?:forepath|shared)\/[^']+)'/g),
      ])
      .map(([, name]) => name);

    expect(used.length).toBeGreaterThan(5);
    expect([...new Set(used)].filter((name) => !(name in HOST_MODULES))).toEqual([]);
  });
});
