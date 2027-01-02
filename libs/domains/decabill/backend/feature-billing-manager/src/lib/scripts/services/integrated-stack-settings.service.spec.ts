import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';

import { IntegratedStackSettingsService } from './integrated-stack-settings.service';

describe('IntegratedStackSettingsService', () => {
  const declared = [{ addonId: 'a-2', mandatory: true, declared: true }];
  const childAddons = {
    validate: jest.fn(async (childAddonIds: unknown, mandatoryChildAddonIds: unknown) => ({
      childAddonIds: childAddonIds as string[],
      mandatoryChildAddonIds: mandatoryChildAddonIds as string[],
    })),
    listDeclaredForScript: jest.fn(),
    listDeclaredForStack: jest.fn(async (key: string) => (key === 'external-stack' ? declared : [])),
  };
  let row: { id: string; moduleKey: string; isIntegrated: boolean; childAddonIds: string[] } | null;
  const scripts = {
    findByModuleKey: jest.fn(async () => (row ? [{ id: 'own', isIntegrated: false }, row] : [])),
    findIntegrated: jest.fn(async () => (row ? [row] : [])),
    update: jest.fn(async (_id: string, lists: object) => Object.assign(row ?? {}, lists)),
  };
  const stacks = new IntegratedStackRegistryService();
  const service = new IntegratedStackSettingsService(scripts as never, stacks, childAddons);

  stacks.register({ key: 'console-stack', displayName: 'Console' });
  stacks.register(
    { key: 'external-stack', displayName: 'External', childAddons: [{ addonKey: 'dns', mandatory: true }] },
    { external: true },
  );

  beforeEach(() => {
    jest.clearAllMocks();
    row = { id: 's-1', moduleKey: 'console-stack', isIntegrated: true, childAddonIds: [] };
  });

  it('lists the stacks with what is stored and what they declare', async () => {
    Object.assign(row as object, { childAddonIds: ['a-1'], mandatoryChildAddonIds: ['a-1'] });

    await expect(service.list()).resolves.toEqual([
      {
        key: 'console-stack',
        displayName: 'Console',
        external: false,
        editable: true,
        childAddonIds: ['a-1'],
        mandatoryChildAddonIds: ['a-1'],
        declaredChildAddons: [],
        compatibleOsImages: [],
      },
      {
        key: 'external-stack',
        displayName: 'External',
        external: true,
        editable: false,
        childAddonIds: [],
        mandatoryChildAddonIds: [],
        declaredChildAddons: declared,
        compatibleOsImages: [],
      },
    ]);
  });

  it('stores checked lists with the script of the stack', async () => {
    await expect(service.updateChildAddons('console-stack', ['a-1'], ['a-1'])).resolves.toMatchObject({
      key: 'console-stack',
      childAddonIds: ['a-1'],
      mandatoryChildAddonIds: ['a-1'],
    });
    expect(scripts.update).toHaveBeenCalledWith('s-1', { childAddonIds: ['a-1'], mandatoryChildAddonIds: ['a-1'] });
  });

  it.each([
    ['nope', 'is not registered'],
    ['external-stack', 'are declared by its module and cannot be edited'],
  ])('refuses the stack %s', async (key, message) => {
    await expect(service.updateChildAddons(key, [], [])).rejects.toThrow(message);
    expect(scripts.update).not.toHaveBeenCalled();
  });

  it('refuses a stack whose script does not exist yet', async () => {
    row = null;

    await expect(service.updateChildAddons('console-stack', ['a-1'], [])).rejects.toThrow(
      'has no integrated script yet',
    );
  });
});
