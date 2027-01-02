import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compareAccessList } from './access-list-file';
import type { RouteAccess } from './access.types';

const route: RouteAccess = { route: 'GET /a', handler: 'A.get', access: 'signedIn', roles: [], scopes: [], guards: [] };

describe('compareAccessList', () => {
  const { UPDATE_ACCESS_LIST, CI } = process.env;
  const folder = mkdtempSync(join(tmpdir(), 'access-list-'));
  const file = join(folder, 'access-list.txt');

  afterEach(() => {
    process.env.UPDATE_ACCESS_LIST = UPDATE_ACCESS_LIST ?? '';
    process.env.CI = CI ?? '';
  });

  afterAll(() => rmSync(folder, { recursive: true }));

  it('writes the list only when asked, and never in the pipeline', () => {
    process.env.CI = '';
    expect(compareAccessList(file, { routes: [route], live: [] }, process.env).stored).toEqual([]);

    process.env.UPDATE_ACCESS_LIST = 'true';
    process.env.CI = 'true';
    expect(compareAccessList(file, { routes: [route], live: [] }, process.env).stored).toEqual([]);

    process.env.CI = '';
    expect(compareAccessList(file, { routes: [route], live: [] }, process.env).stored).toEqual([
      'GET /a: signedIn',
      '',
    ]);
  });

  it('shows a route that lost its marking as a difference', () => {
    const { stored, current } = compareAccessList(
      file,
      { routes: [{ ...route, access: undefined }], live: [] },
      process.env,
    );

    expect(stored).toEqual(['GET /a: signedIn', '']);
    expect(current).toEqual(['GET /a: MISSING', '']);
  });
});
