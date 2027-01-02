import type { OsImage } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  addonFitsAnyOrderOsImage,
  attachOrderOsImage,
  effectiveOrderOsImage,
  hasOrderOsImageFor,
  resolveOrderOsImages,
  type OrderOsImageContext,
} from './order-os-image.util';

function image(id: string, overrides: Partial<OsImage> = {}): OsImage {
  const [distribution, version] = [id.slice(0, id.lastIndexOf('-')), id.slice(id.lastIndexOf('-') + 1)];

  return {
    id,
    providerImage: id,
    distribution,
    version,
    label: `${distribution} ${version}`,
    architectures: ['x86', 'arm'],
    ...overrides,
  };
}

const catalog: OsImage[] = [
  image('ubuntu-22.04'),
  image('ubuntu-24.04'),
  image('ubuntu-26.04'),
  image('debian-12', { architectures: ['x86'] }),
  image('debian-13', { deprecated: true }),
];

function context(overrides: Partial<OrderOsImageContext> = {}): OrderOsImageContext {
  return {
    catalog,
    plan: { allowCustomerOsImageSelection: true, allowedOsImages: [], providerConfigDefaults: {} },
    providerId: 'hetzner',
    option: null,
    addons: [],
    ...overrides,
  };
}

describe('order-os-image.util', () => {
  it('offers the catalog newest first and preselects the newest Ubuntu without a plan default', () => {
    const resolution = resolveOrderOsImages(context());

    expect(resolution.choices.map((choice) => choice.id)).toEqual([
      'ubuntu-26.04',
      'ubuntu-24.04',
      'ubuntu-22.04',
      'debian-12',
    ]);
    expect(resolution.selectable).toEqual(['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04', 'debian-12']);
    expect(resolution.preferred).toBe('ubuntu-26.04');
  });

  it('filters by server type architecture and applies the plan allow-list only when selection is on', () => {
    expect(resolveOrderOsImages(context({ architecture: 'arm' })).selectable).not.toContain('debian-12');

    const allowList = { allowedOsImages: ['ubuntu-24.04', 'debian-12'], providerConfigDefaults: {} };

    expect(
      resolveOrderOsImages(context({ plan: { ...allowList, allowCustomerOsImageSelection: true } })).selectable,
    ).toEqual(['ubuntu-24.04', 'debian-12']);
    expect(
      resolveOrderOsImages(context({ plan: { ...allowList, allowCustomerOsImageSelection: false } })).selectable,
    ).toHaveLength(4);
  });

  it('disables images the option or a selected addon does not support, with the reason', () => {
    const resolution = resolveOrderOsImages(
      context({
        option: { label: 'Bare server', compatibleOsImages: ['ubuntu>=22.04'] },
        addons: [
          { id: 'a1', name: 'Backup agent', compatibleOsImages: ['ubuntu-2?.04', 'debian-*'] },
          { id: 'a2', name: 'Any' },
        ],
      }),
    );
    const byId = Object.fromEntries(resolution.choices.map((choice) => [choice.id, choice]));

    expect(resolution.selectable).toEqual(['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04']);
    expect(byId['debian-12']).toEqual(expect.objectContaining({ disabled: true }));
    expect(byId['debian-12']?.reason).toContain('Bare server');

    const narrowed = resolveOrderOsImages(
      context({ addons: [{ id: 'a1', name: 'Backup agent', compatibleOsImages: ['ubuntu<24.04'] }] }),
    );

    expect(narrowed.selectable).toEqual(['ubuntu-22.04']);
    expect(narrowed.choices.find((choice) => choice.id === 'ubuntu-26.04')?.reason).toContain('Backup agent');
    expect(narrowed.preferred).toBe('ubuntu-22.04');
  });

  it('preselects the plan default for the provider, else the newest of its distribution', () => {
    const plan = {
      allowCustomerOsImageSelection: true,
      allowedOsImages: [],
      providerConfigDefaults: { osImage: 'ubuntu-24.04', osImageByProvider: { 'digital-ocean': 'debian-12' } },
    };

    expect(resolveOrderOsImages(context({ plan })).preferred).toBe('ubuntu-24.04');
    expect(resolveOrderOsImages(context({ plan, providerId: 'digital-ocean' })).preferred).toBe('debian-12');
    expect(
      resolveOrderOsImages(
        context({
          plan: { ...plan, providerConfigDefaults: { osImage: 'debian-11' } },
          addons: [{ id: 'a', name: 'A', compatibleOsImages: ['debian-*', 'ubuntu-22.04'] }],
        }),
      ).preferred,
    ).toBe('debian-12');
  });

  it('keeps a still selectable choice and falls back to the preselection otherwise', () => {
    const resolution = resolveOrderOsImages(context());

    expect(effectiveOrderOsImage(resolution, 'debian-12')).toBe('debian-12');
    expect(effectiveOrderOsImage(resolution, 'debian-13')).toBe('ubuntu-26.04');
    expect(effectiveOrderOsImage(resolution, '')).toBe('ubuntu-26.04');
  });

  it('tells which provisioning options and addons can still get an image', () => {
    const addons = [{ id: 'a', name: 'Debian only', compatibleOsImages: ['debian-*'] }];

    expect(hasOrderOsImageFor(context({ addons }), { label: 'Stack', compatibleOsImages: ['ubuntu>=22.04'] })).toBe(
      false,
    );
    expect(hasOrderOsImageFor(context({ addons }), { label: 'Custom', compatibleOsImages: [] })).toBe(true);
    expect(hasOrderOsImageFor(context({ catalog: [], addons }), { label: 'Stack', compatibleOsImages: ['x-1'] })).toBe(
      true,
    );

    const base = { catalog, plan: context().plan, providerId: 'hetzner' };
    const ubuntuOnly = [{ label: 'Stack', compatibleOsImages: ['ubuntu>=22.04'] }];

    expect(addonFitsAnyOrderOsImage(base, ubuntuOnly, addons[0])).toBe(false);
    expect(
      addonFitsAnyOrderOsImage(base, [...ubuntuOnly, { label: 'Custom', compatibleOsImages: [] }], addons[0]),
    ).toBe(true);
    expect(addonFitsAnyOrderOsImage(base, [], addons[0])).toBe(true);
  });

  it('sends the image only when the plan lets customers choose', () => {
    const config: Record<string, unknown> = { service: 'none', osImage: 'stale' };

    attachOrderOsImage(
      config,
      { allowCustomerOsImageSelection: false, allowedOsImages: [], providerConfigDefaults: {} },
      'ubuntu-24.04',
    );
    expect(config).toEqual({ service: 'none' });

    attachOrderOsImage(
      config,
      { allowCustomerOsImageSelection: true, allowedOsImages: [], providerConfigDefaults: {} },
      'ubuntu-24.04',
    );
    expect(config).toEqual({ service: 'none', osImage: 'ubuntu-24.04' });
  });
});
