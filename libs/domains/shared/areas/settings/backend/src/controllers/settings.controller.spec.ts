import { resetSettingsOverridesRegistryForTests } from '@forepath/shared/backend/util-settings-overrides';
import { VersionsModule } from '@forepath/shared/backend/util-versions';
import { Controller, type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { SETTINGS_PERMISSIONS } from '../constants/settings-area.tokens';
import { SettingsService } from '../services/settings.service';
import { createSettingsTestBed } from '../testing/settings.testing';

import { SettingsController } from './settings.controller';

describe('SettingsController', () => {
  let app: INestApplication;
  let bed: ReturnType<typeof createSettingsTestBed>;
  const send = async (method: string, path: string, version?: string, value?: string) => {
    const response = await fetch(`${await app.getUrl()}/settings${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(version ? { 'x-entry-version': version } : {}) },
      ...(value === undefined ? {} : { body: JSON.stringify({ value }) }),
    });

    return { status: response.status, body: await response.json() };
  };

  beforeEach(async () => {
    resetSettingsOverridesRegistryForTests();
    bed = createSettingsTestBed();
    Controller('settings')(SettingsController);

    const connection = { connect: jest.fn(), query: async () => [{ isDone: true }], release: jest.fn() };
    const testing = await Test.createTestingModule({
      imports: [
        {
          module: class DataModule {},
          global: true,
          providers: [{ provide: DataSource, useValue: { createQueryRunner: () => connection } }],
          exports: [DataSource],
        },
        VersionsModule,
      ],
      controllers: [SettingsController],
      providers: [
        { provide: SettingsService, useValue: bed.service },
        { provide: SETTINGS_PERMISSIONS, useValue: bed.permissions },
      ],
    }).compile();

    app = testing.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(0, '127.0.0.1');
  });

  afterEach(() => app.close());

  it('saves and removes a value for the person who is signed in', async () => {
    expect(await send('PUT', '/TEST_LOGO?viewTenantId=acme', '0', 'a')).toMatchObject({
      status: 200,
      body: { value: 'a', version: expect.any(String) },
    });
    expect(bed.notices.settingUpdated).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'u1');
    expect((await send('DELETE', '/TEST_LOGO?viewTenantId=acme')).body).toMatchObject({ value: null, version: '0' });
  });

  it('does not overwrite what somebody else has saved, neither with a value nor by removing it', async () => {
    await send('PUT', '/TEST_LOGO', '0', 'from somebody else');

    const conflict = { status: 409, body: { code: 'ENTRY_CHANGED', current: { value: 'from somebody else' } } };

    expect(await send('PUT', '/TEST_LOGO', '0', 'mine')).toMatchObject(conflict);
    expect(await send('DELETE', '/TEST_LOGO', 'older')).toMatchObject(conflict);
    expect(bed.overrides.rows.map(({ value }) => value)).toEqual(['from somebody else']);
  });

  it('works without a version, as scripts from before send it', async () => {
    await send('PUT', '/TEST_LOGO', undefined, 'a');

    expect((await send('PUT', '/TEST_LOGO', undefined, 'b')).body.value).toBe('b');
  });

  it('gives nobody the values of a foreign tenant because of a wrong version', async () => {
    bed.overrides.rows = [{ scopeKey: 'operator', settingKey: 'TEST_LOGO', value: 'foreign' }];
    bed.permissions.homeTenantId = 'acme';

    const answer = await send('PUT', '/TEST_LOGO?viewTenantId=operator', 'guessed', 'mine');

    expect(answer.status).toBe(403);
    expect(JSON.stringify(answer.body)).not.toContain('foreign');
  });

  it('checks the input', async () => {
    expect((await send('GET', '?level=all')).status).toBe(400);
    expect((await send('GET', '?level=tenant')).body).toMatchObject({ level: 'tenant', tenantId: 'operator' });
    expect((await send('PUT', '/TEST_INTERVAL?level=global', '0', '1')).status).toBe(400);
  });
});
