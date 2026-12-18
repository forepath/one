import type { DestroyRef } from '@angular/core';
import type { AddonResponse, OsImage, ScriptResponse } from '@forepath/decabill/frontend/data-access-billing-console';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import {
  isOsImageUsableByAnyOption,
  planAllowedOsImageOptions,
  planDefaultOsImageOptions,
  planOptionOsImageCompatibility,
  PlanOsImageCatalogs,
  provisioningOptionOsImagePatterns,
} from './plan-os-images';

function image(id: string, label = id): OsImage {
  const index = id.lastIndexOf('-');

  return {
    id,
    providerImage: id,
    distribution: id.slice(0, index),
    version: id.slice(index + 1),
    label,
    architectures: ['x86'],
  };
}

const destroyRef = { onDestroy: () => () => undefined } as unknown as DestroyRef;
const catalog = [
  image('ubuntu-26.04', 'Ubuntu 26.04'),
  image('ubuntu-22.04', 'Ubuntu 22.04'),
  image('debian-12', 'Debian 12'),
  // Outside the built-in provisioning list.
  image('fedora-44', 'Fedora 44'),
];
const sources = {
  scripts: [
    { id: 's-debian', compatibleOsImages: ['debian-*'] },
    { id: 's-any', compatibleOsImages: [] },
  ] as unknown as ScriptResponse[],
  integratedStacks: [
    { key: 'agenstra-controller', moduleKey: 'agenstra-controller', compatibleOsImages: ['ubuntu>=24.04'] },
  ] as unknown as ScriptResponse[],
  addons: [
    { id: 'parent', compatibleOsImages: [], childAddonIds: ['child'], mandatoryChildAddonIds: ['child'] },
    { id: 'child', compatibleOsImages: ['ubuntu-*'] },
  ] as unknown as AddonResponse[],
};

describe('plan-os-images', () => {
  it('resolves the patterns of each provisioning option kind', () => {
    expect(provisioningOptionOsImagePatterns('none', sources)).toEqual([...BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES]);
    expect(provisioningOptionOsImagePatterns('integrated:agenstra-controller', sources)).toEqual(['ubuntu>=24.04']);
    expect(provisioningOptionOsImagePatterns('integrated:unknown', sources)).toEqual([
      ...BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
    ]);
    expect(provisioningOptionOsImagePatterns('custom:s-debian', sources)).toEqual(['debian-*']);
    expect(provisioningOptionOsImagePatterns('custom:missing', sources)).toEqual([]);
  });

  it('adds the mandatory addons (transitively) to every option', () => {
    const options = planOptionOsImageCompatibility({
      optionKeys: ['custom:s-any'],
      mandatoryAddonIds: ['parent'],
      sources,
    });

    expect(options).toEqual([{ optionKey: 'custom:s-any', lists: [[], [], ['ubuntu-*']] }]);
    expect(planOptionOsImageCompatibility({ optionKeys: [], mandatoryAddonIds: [], sources })).toEqual([
      { optionKey: '', lists: [] },
    ]);
  });

  it('allow-list: disables images no option supports; default: requires every option and the allow-list', () => {
    const options = planOptionOsImageCompatibility({
      optionKeys: ['none', 'custom:s-debian'],
      mandatoryAddonIds: [],
      sources,
    });

    expect(isOsImageUsableByAnyOption('debian-12', options)).toBe(true);
    expect(
      planAllowedOsImageOptions(catalog, options)
        .filter((option) => option.disabled)
        .map((option) => option.value),
    ).toEqual(['fedora-44']);

    const noneOnly = planOptionOsImageCompatibility({ optionKeys: ['none'], mandatoryAddonIds: [], sources });
    const allowed = planAllowedOsImageOptions(catalog, noneOnly);

    expect(allowed.find((option) => option.value === 'debian-12')?.disabled).toBeFalsy();
    expect(allowed.find((option) => option.value === 'fedora-44')).toEqual(expect.objectContaining({ disabled: true }));

    const defaults = planDefaultOsImageOptions(catalog, noneOnly, {
      selectionEnabled: true,
      allowedOsImages: ['ubuntu-22.04'],
    });

    expect(defaults.map((option) => [option.id, option.disabled])).toEqual([
      ['ubuntu-26.04', true],
      ['ubuntu-22.04', false],
      ['debian-12', true],
      ['fedora-44', true],
    ]);
    expect(
      planDefaultOsImageOptions(catalog, noneOnly, { selectionEnabled: false, allowedOsImages: ['ubuntu-22.04'] })[0]
        ?.disabled,
    ).toBe(false);
  });

  it('loads the catalogs of the providers once and merges them', () => {
    const service = {
      getProviderOsImages: jest.fn((providerId: string) =>
        providerId === 'broken'
          ? throwError(() => new Error('x'))
          : of([image('ubuntu-24.04'), { ...image('x-1'), deprecated: true }]),
      ),
    };
    const catalogs = new PlanOsImageCatalogs(service, destroyRef);

    catalogs.load(['hetzner', 'broken'], 'st-1');
    catalogs.load(['broken', 'hetzner'], 'st-1');

    expect(service.getProviderOsImages).toHaveBeenCalledTimes(2);
    expect(catalogs.catalogFor('hetzner').map((entry) => entry.id)).toEqual(['ubuntu-24.04']);
    expect(catalogs.catalogFor('broken')).toEqual([]);
    expect(catalogs.merged().map((entry) => entry.id)).toEqual(['ubuntu-24.04']);
    expect(catalogs.loading()).toBe(false);

    catalogs.reset();
    expect(catalogs.catalogs()).toEqual({});
  });
});
