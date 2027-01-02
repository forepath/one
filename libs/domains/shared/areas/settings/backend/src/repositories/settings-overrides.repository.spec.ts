import { GLOBAL_SETTINGS_SCOPE } from '@forepath/shared/backend/util-settings-overrides';
import type { DataSource } from 'typeorm';

import { SettingsOverridesRepository } from './settings-overrides.repository';

describe('SettingsOverridesRepository', () => {
  const rows = { find: jest.fn(), upsert: jest.fn(), delete: jest.fn() };
  const create = (hasTenants: boolean) =>
    new SettingsOverridesRepository({ getRepository: () => rows } as unknown as DataSource, {
      entity: class Row {},
      hasTenants,
    });

  beforeEach(() => jest.clearAllMocks());

  it('lists the values of all tenants without their history', async () => {
    rows.find.mockResolvedValue([{ id: '1', scopeKey: 'acme', settingKey: 'SMTP_HOST', value: 'mail' }]);

    await expect(create(true).listAll()).resolves.toEqual([
      { scopeKey: 'acme', settingKey: 'SMTP_HOST', value: 'mail' },
    ]);
  });

  it('keeps one value per tenant and setting', async () => {
    await create(true).upsert({ scopeKey: 'acme', settingKey: 'SMTP_HOST', value: 'mail' });

    expect(rows.upsert).toHaveBeenCalledWith(
      { scopeKey: 'acme', settingKey: 'SMTP_HOST', value: 'mail', updatedByUserId: null },
      { conflictPaths: ['scopeKey', 'settingKey'] },
    );
  });

  it('knows no scope in products without tenants', async () => {
    const repository = create(false);

    rows.find.mockResolvedValue([{ id: '1', settingKey: 'SMTP_HOST', value: 'mail' }]);
    await repository.upsert({ scopeKey: GLOBAL_SETTINGS_SCOPE, settingKey: 'SMTP_HOST', value: 'mail' }, 'u1');

    expect(rows.upsert).toHaveBeenCalledWith(
      { settingKey: 'SMTP_HOST', value: 'mail', updatedByUserId: 'u1' },
      { conflictPaths: ['settingKey'] },
    );
    await expect(repository.listAll()).resolves.toEqual([
      { scopeKey: GLOBAL_SETTINGS_SCOPE, settingKey: 'SMTP_HOST', value: 'mail' },
    ]);
    await expect(repository.upsert({ scopeKey: 'acme', settingKey: 'SMTP_HOST', value: 'a' })).rejects.toThrow();
    await expect(repository.remove('acme', 'SMTP_HOST')).resolves.toBe(false);
    expect(rows.delete).not.toHaveBeenCalled();
  });

  it.each([
    [1, true],
    [0, false],
    [null, false],
  ])('says whether there was a value (%s rows)', async (affected, expected) => {
    rows.delete.mockResolvedValue({ affected });

    await expect(create(true).remove('acme', 'SMTP_HOST')).resolves.toBe(expected);
  });
});
