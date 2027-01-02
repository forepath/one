import files, { createFilesRoutes } from './files.area-ui';

describe('console part of the area files', () => {
  it('names its setting', () => {
    expect(files).toMatchObject({ key: 'files', kind: 'area' });
    expect(files.labels?.settings?.['STORED_FILES_BACKFILL_INTERVAL'].title).toContain('Stored file backfill');
  });

  it('protects the file explorer with the guards of the application', async () => {
    const guard = () => true;
    const [route] = createFilesRoutes([guard]);

    expect(route).toMatchObject({ path: 'administration/file-explorer', canActivate: [guard] });
    await expect(route.loadComponent?.()).resolves.toBeDefined();
  });
});
