import { join } from 'node:path';

import { collectAccess, compareAccessList, findAccessProblems } from '@forepath/shared/backend/util-access';
import { compareUnprotectedRoutes } from '@forepath/shared/backend/util-versions';

const ENVIRONMENT = { AUTHENTICATION_METHOD: 'api-key', STATIC_API_KEY: 'test' };

describe('access to the application', () => {
  const before = { ...process.env };
  let access: Awaited<ReturnType<typeof collectAccess>>;

  beforeAll(async () => {
    Object.assign(process.env, ENVIRONMENT);
    const { AppModule } = await import('./app.module');

    access = await collectAccess(AppModule.register());
  }, 180_000);

  afterAll(() => {
    process.env = before;
  });

  it('finds the routes and live connections of all modules', () => {
    expect(access.routes.length).toBeGreaterThan(130);
    expect(access.live).toHaveLength(1);
  });

  it('knows who may use each of them', () => {
    expect(findAccessProblems(access.routes, access.live)).toEqual([]);
  });

  // Every difference has to be intended. The README of util-access says how to write the list again.
  it('is the same as in access-list.txt', () => {
    const { stored, current } = compareAccessList(join(__dirname, '../../access-list.txt'), access, process.env);

    expect(current).toEqual(stored);
  });

  // The README of util-versions says how to take a route out of the file. It never gets new ones.
  it('protects changes from being overwritten, apart from the routes in unprotected-routes.txt', () => {
    const file = join(__dirname, '../../unprotected-routes.txt');

    expect(compareUnprotectedRoutes(file, access.controllers, process.env)).toEqual({ added: [], done: [] });
  });
});
