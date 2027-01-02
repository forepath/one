import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { HOST_MODULES } from './host-modules';

const ROOT = join(__dirname, '../../../../..');
/** Packages bring a copy of a library with the commercial license, the application itself also runs without them. */
const isCommercial = (name: string): boolean => {
  const project = join(ROOT, 'libs/domains', name.replace('@forepath/', ''), 'project.json');

  return existsSync(project) && readFileSync(project, 'utf8').includes('"license:busl"');
};

describe('HOST_MODULES', () => {
  it('contains no library with the commercial license', () => {
    expect(Object.keys(HOST_MODULES).filter(isCommercial)).toEqual([]);
    expect(isCommercial('@forepath/decabill/backend/util-addon-scripts')).toBe(true);
  });

  it('contains everything that our own contributors use, so that others can do the same', () => {
    const libraries = join(__dirname, '../../../../../libs/domains');
    const used = globSync('{decabill,shared}/contributors/*/backend/src/**/*.ts', { cwd: libraries })
      .filter((file) => !/\.(spec|testing)\.ts$/.test(file))
      .flatMap((file) => [...readFileSync(join(libraries, file), 'utf8').matchAll(/from '(@forepath\/[^']+)'/g)])
      .map(([, name]) => name);

    expect(used.length).toBeGreaterThan(20);
    expect([...new Set(used)].filter((name) => !(name in HOST_MODULES) && !isCommercial(name))).toEqual([]);
  });
});
