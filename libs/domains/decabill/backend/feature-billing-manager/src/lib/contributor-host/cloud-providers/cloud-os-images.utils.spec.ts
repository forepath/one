import { buildFallbackOsImages, toOsImageCatalog } from './cloud-os-images.utils';

describe('toOsImageCatalog', () => {
  it('gives images the ids that all providers share', () => {
    const image = { distribution: 'debian', version: '13', label: 'Debian 13', architectures: ['x86' as const] };

    expect(
      toOsImageCatalog([
        { ...image, ref: 'a', regions: ['fra'] },
        { ...image, ref: 'b' },
      ]),
    ).toEqual([{ ...image, id: 'debian-13', providerImage: 'a', regions: ['fra'] }]);
  });
});

describe('buildFallbackOsImages', () => {
  it('builds images from ids', () => {
    expect(buildFallbackOsImages({ ids: ['debian-13', ''], architectures: ['arm'] })).toEqual([
      {
        id: 'debian-13',
        distribution: 'debian',
        version: '13',
        label: 'Debian 13',
        providerImage: 'debian-13',
        architectures: ['arm'],
      },
    ]);
    expect(buildFallbackOsImages(undefined)).toEqual([]);
  });
});
