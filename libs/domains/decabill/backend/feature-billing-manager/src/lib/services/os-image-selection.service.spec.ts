import type { OsImageDto } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { OsImagesOfScriptsService } from '../contributor-host/servers/os-images-of-scripts.service';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { OsImageSelectionService, type ResolveOrderOsImageParams } from './os-image-selection.service';

function image(id: string, overrides: Partial<OsImageDto> = {}): OsImageDto {
  const [distribution, version] = [id.slice(0, id.indexOf('-')), id.slice(id.indexOf('-') + 1)];

  return {
    id,
    providerImage: `ref-${id}`,
    distribution,
    version,
    label: id,
    architectures: ['x86', 'arm'],
    ...overrides,
  };
}

const CATALOG: OsImageDto[] = [
  image('ubuntu-22.04'),
  image('ubuntu-24.04'),
  image('ubuntu-26.04'),
  image('debian-12'),
  image('debian-13'),
  // Outside the built-in provisioning (BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES).
  image('fedora-44'),
  image('ubuntu-20.04', { deprecated: true }),
];

function createService(
  options: {
    supported?: boolean;
    catalog?: OsImageDto[];
    serverTypes?: Array<{ id: string; architecture?: string }>;
    scripts?: Record<string, string[] | undefined>;
    stacks?: Record<string, string[] | undefined>;
    getOsImagesError?: Error;
  } = {},
) {
  const catalogDispatch = {
    supportsOsImageSelection: jest.fn().mockReturnValue(options.supported ?? true),
    getOsImages: options.getOsImagesError
      ? jest.fn().mockRejectedValue(options.getOsImagesError)
      : jest.fn().mockResolvedValue(options.catalog ?? CATALOG),
    getServerTypes: jest.fn().mockResolvedValue(options.serverTypes ?? []),
  };
  const scriptsRepository = {
    findById: jest.fn(async (id: string) =>
      options.scripts && id in options.scripts ? { id, compatibleOsImages: options.scripts[id] } : null,
    ),
  };
  const integratedStackRegistry = new IntegratedStackRegistryService();

  for (const [key, compatibleOsImages] of Object.entries(options.stacks ?? {})) {
    integratedStackRegistry.register({
      key,
      displayName: key,
      compatibleOsImages,
      legacyKeys: key === 'agenstra-controller' ? ['controller'] : [],
    });
  }

  const service = new OsImageSelectionService(
    catalogDispatch as never,
    new OsImagesOfScriptsService(scriptsRepository as never, integratedStackRegistry),
  );

  return { service, catalogDispatch, scriptsRepository, integratedStackRegistry };
}

function orderParams(overrides: Partial<ResolveOrderOsImageParams> = {}): ResolveOrderOsImageParams {
  return {
    plan: { allowCustomerOsImageSelection: true, allowedOsImages: [], providerConfigDefaults: {} },
    provider: 'hetzner',
    selection: { service: 'none' },
    addons: [],
    requestedOsImage: null,
    ...overrides,
  };
}

describe('OsImageSelectionService', () => {
  describe('resolveOrderOsImage', () => {
    it('returns null for providers without OS image support', async () => {
      const { service, catalogDispatch } = createService({ supported: false });

      await expect(service.resolveOrderOsImage(orderParams())).resolves.toBeNull();
      expect(catalogDispatch.getOsImages).not.toHaveBeenCalled();
    });

    it('preselects the plan default and ignores the request when selection is disabled', async () => {
      const { service } = createService();

      await expect(
        service.resolveOrderOsImage(
          orderParams({
            plan: {
              allowCustomerOsImageSelection: false,
              allowedOsImages: ['debian-12'],
              providerConfigDefaults: { osImage: 'ubuntu-24.04' },
            },
            requestedOsImage: 'debian-12',
          }),
        ),
      ).resolves.toEqual({ osImage: 'ubuntu-24.04', osImageProviderRef: 'ref-ubuntu-24.04' });
    });

    it('preselects the newest ubuntu when nothing is configured and selection is disabled', async () => {
      const { service } = createService();

      await expect(
        service.resolveOrderOsImage(
          orderParams({
            plan: { allowCustomerOsImageSelection: false, allowedOsImages: [], providerConfigDefaults: {} },
            selection: { service: 'custom', scriptId: 's1' },
          }),
        ),
      ).resolves.toEqual({ osImage: 'ubuntu-26.04', osImageProviderRef: 'ref-ubuntu-26.04' });
    });

    it('prefers osImageByProvider over osImage', async () => {
      const { service } = createService({ scripts: { s1: [] } });

      await expect(
        service.resolveOrderOsImage(
          orderParams({
            plan: {
              allowCustomerOsImageSelection: false,
              allowedOsImages: [],
              providerConfigDefaults: { osImage: 'ubuntu-24.04', osImageByProvider: { hetzner: 'debian-12' } },
            },
            selection: { service: 'custom', scriptId: 's1' },
          }),
        ),
      ).resolves.toEqual({ osImage: 'debian-12', osImageProviderRef: 'ref-debian-12' });
    });

    it('falls back to the newest image of the default distribution when the default is not selectable', async () => {
      const { service } = createService({ scripts: { s1: ['debian-*'] } });

      await expect(
        service.resolveOrderOsImage(
          orderParams({
            plan: {
              allowCustomerOsImageSelection: false,
              allowedOsImages: [],
              providerConfigDefaults: { osImage: 'debian-11' },
            },
            selection: { service: 'custom', scriptId: 's1' },
          }),
        ),
      ).resolves.toEqual({ osImage: 'debian-13', osImageProviderRef: 'ref-debian-13' });
    });

    it('honours a valid requested image when selection is enabled', async () => {
      const { service } = createService();

      await expect(service.resolveOrderOsImage(orderParams({ requestedOsImage: 'ubuntu-22.04' }))).resolves.toEqual({
        osImage: 'ubuntu-22.04',
        osImageProviderRef: 'ref-ubuntu-22.04',
      });
    });

    it('rejects a requested image outside the allow-list', async () => {
      const { service } = createService();

      await expect(
        service.resolveOrderOsImage(
          orderParams({
            plan: {
              allowCustomerOsImageSelection: true,
              allowedOsImages: ['ubuntu-26.04'],
              providerConfigDefaults: {},
            },
            requestedOsImage: 'ubuntu-24.04',
          }),
        ),
      ).rejects.toThrow('osImage "ubuntu-24.04" is not available for this plan');
    });

    it('rejects a requested deprecated / unknown image', async () => {
      const { service } = createService();

      await expect(service.resolveOrderOsImage(orderParams({ requestedOsImage: 'ubuntu-20.04' }))).rejects.toThrow(
        BadRequestException,
      );
    });

    it('names the addon that blocks the requested image', async () => {
      const { service } = createService();

      await expect(
        service.resolveOrderOsImage(
          orderParams({
            requestedOsImage: 'ubuntu-24.04',
            addons: [
              { name: 'Fine', compatibleOsImages: [] },
              { name: 'Docker Next', compatibleOsImages: ['ubuntu>=26.04'] },
            ],
          }),
        ),
      ).rejects.toThrow('The selected add-ons are not compatible with Ubuntu 24.04: Docker Next');
    });

    it('names an addon that fits no image', async () => {
      const { service } = createService();

      await expect(
        service.resolveOrderOsImage(
          orderParams({
            addons: [
              { name: 'Ok', compatibleOsImages: ['ubuntu-*'] },
              { name: 'Windows Only', compatibleOsImages: ['windows-*'] },
            ],
          }),
        ),
      ).rejects.toThrow('No operating system image is compatible with the selected add-ons: Windows Only');
    });

    it('rejects when the provisioning option itself fits no image', async () => {
      const { service } = createService({ scripts: { s1: ['alpine-*'] } });

      await expect(
        service.resolveOrderOsImage(orderParams({ selection: { service: 'custom', scriptId: 's1' } })),
      ).rejects.toThrow('No operating system image is available for the selected provisioning option on this plan');
    });

    it('treats an empty allow-list as every image', async () => {
      const { service } = createService({ scripts: { s1: [] } });

      await expect(
        service.resolveOrderOsImage(
          orderParams({ requestedOsImage: 'debian-13', selection: { service: 'custom', scriptId: 's1' } }),
        ),
      ).resolves.toEqual({ osImage: 'debian-13', osImageProviderRef: 'ref-debian-13' });
    });

    it('filters by server type architecture', async () => {
      const { service, catalogDispatch } = createService({
        catalog: [
          image('ubuntu-24.04', { architectures: ['x86', 'arm'] }),
          image('ubuntu-26.04', { architectures: ['x86'] }),
        ],
        serverTypes: [{ id: 'cax11', architecture: 'ARM' }],
      });

      await expect(
        service.resolveOrderOsImage(orderParams({ serverType: 'cax11', providerDefaults: { k: 'v' } })),
      ).resolves.toEqual({ osImage: 'ubuntu-24.04', osImageProviderRef: 'ref-ubuntu-24.04' });
      expect(catalogDispatch.getServerTypes).toHaveBeenCalledWith('hetzner', { k: 'v' });
      await expect(
        service.resolveOrderOsImage(orderParams({ serverType: 'cax11', requestedOsImage: 'ubuntu-26.04' })),
      ).rejects.toThrow('osImage "ubuntu-26.04" is not available for this plan');
    });

    it('ignores architecture when server types cannot be read', async () => {
      const { service, catalogDispatch } = createService();

      catalogDispatch.getServerTypes.mockRejectedValue(new Error('down'));

      await expect(service.resolveOrderOsImage(orderParams({ serverType: 'cx22' }))).resolves.toEqual({
        osImage: 'ubuntu-26.04',
        osImageProviderRef: 'ref-ubuntu-26.04',
      });
    });

    it('filters by region', async () => {
      const { service } = createService({
        catalog: [image('ubuntu-24.04'), image('ubuntu-26.04', { regions: ['nyc1'] })],
      });

      await expect(service.resolveOrderOsImage(orderParams({ region: 'FRA1' }))).resolves.toEqual({
        osImage: 'ubuntu-24.04',
        osImageProviderRef: 'ref-ubuntu-24.04',
      });
      await expect(service.resolveOrderOsImage(orderParams({ region: 'nyc1' }))).resolves.toEqual({
        osImage: 'ubuntu-26.04',
        osImageProviderRef: 'ref-ubuntu-26.04',
      });
    });

    it('returns the catalog providerImage as the provider ref', async () => {
      const { service } = createService({ catalog: [image('ubuntu-26.04', { providerImage: 'ubuntu-26-04-x64' })] });

      await expect(service.resolveOrderOsImage(orderParams({ provider: 'digital-ocean' }))).resolves.toEqual({
        osImage: 'ubuntu-26.04',
        osImageProviderRef: 'ubuntu-26-04-x64',
      });
    });
  });

  describe('compatibilityForSelection', () => {
    it('returns the built-in list for none', async () => {
      const { service } = createService();

      await expect(service.compatibilityForSelection({ service: 'none' })).resolves.toEqual([
        'ubuntu>=22.04',
        'debian>=12',
        'rocky>=9',
        'alma>=9',
        'centos-stream>=9',
      ]);
    });

    it('returns the normalized script list for custom', async () => {
      const { service, scriptsRepository } = createService({
        scripts: { s1: [' Ubuntu-* ', 'debian>=12', 'bad pattern'] },
      });

      await expect(service.compatibilityForSelection({ service: 'custom', scriptId: 's1' })).resolves.toEqual([
        'ubuntu-*',
        'debian>=12',
      ]);
      expect(scriptsRepository.findById).toHaveBeenCalledWith('s1');
    });

    it('returns no restriction for custom without script or unknown script', async () => {
      const { service, scriptsRepository } = createService();

      await expect(service.compatibilityForSelection({ service: 'custom' })).resolves.toEqual([]);
      expect(scriptsRepository.findById).not.toHaveBeenCalled();
      await expect(service.compatibilityForSelection({ service: 'custom', scriptId: 'missing' })).resolves.toEqual([]);
    });

    it('returns the registry list for integrated stacks and canonicalizes legacy aliases', async () => {
      const { service } = createService({
        stacks: { 'agenstra-controller': ['ubuntu>=22.04'] },
      });

      await expect(service.compatibilityForSelection({ service: 'agenstra-controller' })).resolves.toEqual([
        'ubuntu>=22.04',
      ]);
      await expect(service.compatibilityForSelection({ service: 'controller' })).resolves.toEqual(['ubuntu>=22.04']);
      await expect(service.compatibilityForSelection({ service: 'unknown-stack' })).resolves.toEqual([]);
    });
  });

  describe('assertPlanOsImageConfiguration', () => {
    const plan = (overrides: Record<string, unknown> = {}) => ({
      allowCustomerOsImageSelection: false,
      allowedOsImages: [] as string[],
      providerConfigDefaults: {} as Record<string, unknown>,
      ...overrides,
    });
    const noneOption = { option: { type: 'none' as const }, label: 'none', mandatoryAddons: [] };

    it('passes for a plan with compatible options', async () => {
      const { service } = createService();

      await expect(
        service.assertPlanOsImageConfiguration({ plan: plan(), providers: ['hetzner'], options: [noneOption] }),
      ).resolves.toBeUndefined();
    });

    it('rejects an option without any image and names mandatory addons', async () => {
      const { service } = createService();

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan(),
          providers: ['hetzner'],
          options: [{ ...noneOption, mandatoryAddons: [{ name: 'Fedora Tool', compatibleOsImages: ['fedora-*'] }] }],
        }),
      ).rejects.toThrow(
        'No OS image on hetzner is compatible with provisioning option "none" and its mandatory add-ons (Fedora Tool)',
      );
    });

    it('rejects a default not offered by the provider', async () => {
      const { service } = createService();

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({ providerConfigDefaults: { osImage: 'fedora-40' } }),
          providers: ['hetzner'],
          options: [noneOption],
        }),
      ).rejects.toThrow('Default OS image "fedora-40" is not offered by provider hetzner');
    });

    it('rejects a default outside the allow-list', async () => {
      const { service } = createService();

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({
            allowCustomerOsImageSelection: true,
            allowedOsImages: ['ubuntu-26.04'],
            providerConfigDefaults: { osImage: 'ubuntu-24.04' },
          }),
          providers: ['hetzner'],
          options: [noneOption],
        }),
      ).rejects.toThrow('Default OS image "ubuntu-24.04" must be one of the allowed OS images');
    });

    it('rejects a default that fits no provisioning option', async () => {
      const { service } = createService();

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({ providerConfigDefaults: { osImage: 'fedora-44' } }),
          providers: ['hetzner'],
          options: [noneOption],
        }),
      ).rejects.toThrow('Default OS image "fedora-44" is not compatible with any provisioning option of this plan');
    });

    it('accepts a default that fits only some provisioning options', async () => {
      const { service } = createService({ scripts: { deb: ['debian-*'] } });

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({ providerConfigDefaults: { osImage: 'ubuntu-24.04' } }),
          providers: ['hetzner'],
          options: [
            noneOption,
            { option: { type: 'custom' as const, scriptId: 'deb' }, label: 'Debian', mandatoryAddons: [] },
          ],
        }),
      ).resolves.toBeUndefined();
    });

    it('rejects the flag without an image-capable provider', async () => {
      const { service } = createService({ supported: false });

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({ allowCustomerOsImageSelection: true }),
          providers: ['other'],
          options: [noneOption],
        }),
      ).rejects.toThrow('allowCustomerOsImageSelection requires a provider with an OS image catalog');
      await expect(
        service.assertPlanOsImageConfiguration({ plan: plan(), providers: ['other'], options: [noneOption] }),
      ).resolves.toBeUndefined();
    });

    it('rejects osImageByProvider for providers without support', async () => {
      const { service, catalogDispatch } = createService();

      catalogDispatch.supportsOsImageSelection.mockImplementation((provider: string) => provider === 'hetzner');

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({ providerConfigDefaults: { osImageByProvider: { other: 'ubuntu-24.04' } } }),
          providers: ['hetzner', 'other'],
          options: [noneOption],
        }),
      ).rejects.toThrow('osImageByProvider references provider "other" without OS image support');
    });

    it('skips catalog checks when the catalog cannot be read', async () => {
      const { service } = createService({ getOsImagesError: new Error('API down') });

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({ providerConfigDefaults: { osImage: 'fedora-40' } }),
          providers: ['hetzner'],
          options: [noneOption],
        }),
      ).resolves.toBeUndefined();
    });

    it('uses script overrides instead of stored script lists', async () => {
      const { service, scriptsRepository } = createService({ scripts: { s1: ['ubuntu-*'] } });
      const customOption = {
        option: { type: 'custom' as const, scriptId: 's1' },
        label: 'custom:s1',
        mandatoryAddons: [],
      };

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan(),
          providers: ['hetzner'],
          options: [customOption],
          scriptOverrides: new Map([['s1', ['alpine-*']]]),
        }),
      ).rejects.toThrow('No OS image on hetzner is compatible with provisioning option "custom:s1"');
      expect(scriptsRepository.findById).not.toHaveBeenCalled();

      await expect(
        service.assertPlanOsImageConfiguration({ plan: plan(), providers: ['hetzner'], options: [customOption] }),
      ).resolves.toBeUndefined();
    });

    it('mentions the allow-list when it narrows the selection', async () => {
      const { service } = createService({ scripts: { s1: ['debian-*'] } });

      await expect(
        service.assertPlanOsImageConfiguration({
          plan: plan({ allowCustomerOsImageSelection: true, allowedOsImages: ['ubuntu-26.04'] }),
          providers: ['hetzner'],
          options: [{ option: { type: 'custom', scriptId: 's1' }, label: 'custom:s1', mandatoryAddons: [] }],
        }),
      ).rejects.toThrow('within the allowed OS images');
    });
  });

  describe('getCatalog', () => {
    it('excludes deprecated images and returns [] for unsupported providers', async () => {
      const { service } = createService();

      expect((await service.getCatalog('hetzner')).map((entry) => entry.id)).not.toContain('ubuntu-20.04');

      const unsupported = createService({ supported: false });

      await expect(unsupported.service.getCatalog('other')).resolves.toEqual([]);
    });
  });
});
