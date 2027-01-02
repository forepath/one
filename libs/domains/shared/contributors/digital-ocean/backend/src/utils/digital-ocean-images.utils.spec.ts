import { toImageSlug, toOsImages } from './digital-ocean-images.utils';

describe('toOsImages', () => {
  it('reads distribution, version and regions', () => {
    expect(
      toOsImages([
        {
          slug: 'ubuntu-26-04-x64',
          distribution: 'Ubuntu',
          name: '26.04 (LTS) x64',
          regions: ['fra1', 'nyc3', ''],
          status: 'available',
          public: true,
        },
        { slug: 'debian-12-x64', distribution: 'Debian', name: '12 x64' },
      ]),
    ).toEqual([
      {
        distribution: 'ubuntu',
        version: '26.04',
        ref: 'ubuntu-26-04-x64',
        label: 'Ubuntu 26.04 (LTS) x64',
        architectures: ['x86'],
        regions: ['fra1', 'nyc3'],
      },
      { distribution: 'debian', version: '12', ref: 'debian-12-x64', label: 'Debian 12 x64', architectures: ['x86'] },
    ]);
  });

  it('uses the same names as other providers', () => {
    const images = toOsImages([
      { slug: 'almalinux-10-x64', distribution: 'AlmaLinux', name: 'AlmaLinux 10' },
      { slug: 'rockylinux-9-x64', distribution: 'Rocky Linux', name: '9 x64' },
      { slug: 'centos-stream-10-x64', distribution: 'CentOS', name: '10 Stream x64' },
      { slug: 'custom-rocky', distribution: 'Rocky Linux', name: '8. x64' },
      // No slug of a distribution and no version in the name.
      { slug: 'gpu-h100x1-base', distribution: 'Ubuntu', name: 'NVIDIA AI/ML Ready Image' },
    ]);

    expect(images.map(({ distribution, version, ref }) => [distribution, version, ref])).toEqual([
      ['alma', '10', 'almalinux-10-x64'],
      ['rocky', '9', 'rockylinux-9-x64'],
      ['centos-stream', '10', 'centos-stream-10-x64'],
      ['rocky', '8', 'custom-rocky'],
    ]);
  });

  it('keeps the first image of a version', () => {
    expect(
      toOsImages([
        { slug: 'ubuntu-24-04-x64', distribution: 'Ubuntu', name: '24.04 (LTS) x64' },
        { slug: 'ubuntu-24-04-x64-legacy', distribution: 'Ubuntu', name: '24.04 x64' },
      ]).map(({ ref }) => ref),
    ).toEqual(['ubuntu-24-04-x64']);
  });

  it('leaves out what cannot be installed or named', () => {
    const ubuntu = { slug: 'ubuntu-24-04-x64', distribution: 'Ubuntu', name: '24.04 x64' };

    expect(
      toOsImages([
        { ...ubuntu, status: 'deleted' },
        { ...ubuntu, public: false },
        { ...ubuntu, slug: null },
        { ...ubuntu, slug: '  ' },
        { slug: 'ubuntu-latest', distribution: 'Ubuntu', name: 'Latest' },
        { slug: 'mystery', distribution: null, name: '12 x64' },
      ]),
    ).toEqual([]);
  });

  it('claims no architecture that the slug does not name', () => {
    expect(toOsImages([{ slug: 'fedora-41', distribution: 'Fedora', name: '41', regions: [] }])).toEqual([
      { distribution: 'fedora', version: '41', ref: 'fedora-41', label: 'Fedora 41', architectures: [] },
    ]);
  });
});

describe('toImageSlug', () => {
  it.each([
    ['ubuntu-26.04', 'ubuntu-26-04-x64'],
    ['rocky-9', 'rockylinux-9-x64'],
    ['alma-10', 'almalinux-10-x64'],
    ['centos-stream-9', 'centos-stream-9-x64'],
    ['ubuntu-26-04-x64', 'ubuntu-26-04-x64'],
    ['12345678', '12345678'],
  ])('%s is %s', (image, slug) => {
    expect(toImageSlug(image)).toBe(slug);
  });
});
