import {
  CONTROLLER_SETTINGS,
  CONTROLLER_SETTINGS_CATEGORIES,
  listControllerSettingCategories,
} from './controller-settings.catalog';

describe('settings of the agent controller', () => {
  it('only use known categories and apply to the whole installation', () => {
    for (const setting of CONTROLLER_SETTINGS) {
      expect(CONTROLLER_SETTINGS_CATEGORIES).toContain(setting.category);
      expect(setting.scope).toBe('global');
    }

    expect(new Set(CONTROLLER_SETTINGS.map(({ key }) => key)).size).toBe(CONTROLLER_SETTINGS.length);
  });

  it('do not contain infrastructure or security', () => {
    const keys = CONTROLLER_SETTINGS.map(({ key }) => key);

    for (const excluded of [
      'ENCRYPTION_KEY',
      'JWT_SECRET',
      'DB_PASSWORD',
      'STATIC_API_KEY',
      'CORS_ORIGIN',
      'CLIENT_ENDPOINT_ALLOWED_HOSTS',
      'CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST',
      'DYNAMIC_PROVISIONING_PROVIDERS',
      'EMBEDDING_DIMENSIONS',
    ]) {
      expect(keys).not.toContain(excluded);
    }
  });

  it('keep their order, with the categories of contributors before the workspaces', () => {
    const added = [{ category: 'acme' }, { category: 'provisioning' }, { category: 'acme' }];

    expect(listControllerSettingCategories(CONTROLLER_SETTINGS)).toEqual(CONTROLLER_SETTINGS_CATEGORIES);
    expect(listControllerSettingCategories([...CONTROLLER_SETTINGS, ...added])).toEqual(
      CONTROLLER_SETTINGS_CATEGORIES.flatMap((name) => (name === 'workspaces' ? ['acme', name] : [name])),
    );
  });
});
