import { HETZNER_METRIC_CHARTS } from '../constants/hetzner.constants';

import { toMetricCharts, toOsImages, toPrice, toServerMetadata } from './hetzner.utils';

describe('toPrice', () => {
  it('reads numbers and texts', () => {
    expect([toPrice('4.5100000000'), toPrice(5), toPrice('no'), toPrice(null), toPrice(undefined)]).toEqual([
      4.51,
      5,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('toOsImages', () => {
  it('joins the architectures of an image', () => {
    expect(
      toOsImages([
        { name: 'ubuntu-24.04', description: 'Ubuntu 24.04', architecture: 'x86', type: 'system', status: 'available' },
        { name: 'ubuntu-24.04', architecture: 'ARM', type: 'system' },
        { name: 'ubuntu-24.04', architecture: 'arm', type: 'system' },
        { name: 'debian-12', architecture: 'x86' },
      ]),
    ).toEqual([
      {
        distribution: 'ubuntu',
        version: '24.04',
        ref: 'ubuntu-24.04',
        label: 'Ubuntu 24.04',
        architectures: ['x86', 'arm'],
        deprecated: false,
      },
      {
        distribution: 'debian',
        version: '12',
        ref: 'debian-12',
        label: 'debian-12',
        architectures: ['x86'],
        deprecated: false,
      },
    ]);
  });

  it.each([
    ['2025-01-01', null, false],
    [null, '2025-01-01', false],
    ['2025-01-01', '2025-01-01', true],
  ])('is deprecated when every architecture is (%s, %s)', (x86, arm, expected) => {
    const [image] = toOsImages([
      { name: 'ubuntu-20.04', architecture: 'x86', deprecated: x86 },
      { name: 'ubuntu-20.04', architecture: 'arm', deprecated: arm },
    ]);

    expect(image.deprecated).toBe(expected);
  });

  it('uses the fields of the image when its name says nothing', () => {
    expect(toOsImages([{ name: 'rocky-9-custom', os_flavor: 'Rocky', os_version: '9' }])).toEqual([
      expect.objectContaining({ distribution: 'rocky', version: '9', ref: 'rocky-9-custom', architectures: [] }),
    ]);
  });

  it('leaves out what cannot be installed or named', () => {
    expect(
      toOsImages([
        { name: 'ubuntu-24.04', type: 'snapshot' },
        { name: 'debian-12', status: 'creating' },
        { name: null, os_flavor: 'ubuntu', os_version: '24.04' },
        { name: 'weird-image' },
        { name: 'other', os_flavor: 'unknown', os_version: null },
      ]),
    ).toEqual([]);
  });
});

describe('toMetricCharts', () => {
  it('reads seconds and texts, and leaves out what has no values', () => {
    const charts = toMetricCharts({
      cpu: {
        values: [
          [1797245940, '1.43'],
          [1797246000, '6.77'],
        ],
      },
      'network.0.bandwidth.in': { values: [[1797245940, '24.4']] },
      'network.0.bandwidth.out': { values: [[1797245940, '19.8']] },
      'disk.0.iops.read': { values: [[1797245940, 'NaN']] },
    });

    expect(charts.map(({ key }) => key)).toEqual(['cpu', 'network-bandwidth']);
    expect(charts[0]).toEqual({
      key: 'cpu',
      title: 'CPU',
      unit: 'percent',
      series: [
        {
          key: 'cpu',
          label: 'CPU',
          points: [
            [1797245940000, 1.43],
            [1797246000000, 6.77],
          ],
        },
      ],
    });
    expect(charts[1].series.map(({ key }) => key)).toEqual(['in', 'out']);
  });

  it('has all charts while there is no value at all', () => {
    expect(toMetricCharts(undefined)).toHaveLength(HETZNER_METRIC_CHARTS.length);
  });
});

describe('toServerMetadata', () => {
  it('names place and image', () => {
    expect(
      toServerMetadata({
        id: 1,
        name: 'a',
        status: 'running',
        datacenter: { name: 'hel1-dc2', location: { name: 'hel1' } },
        image: { name: 'debian-13', description: 'Debian 13' },
      }),
    ).toEqual({
      location: 'hel1',
      locationName: 'Helsinki',
      datacenter: 'hel1-dc2',
      osImage: 'debian-13',
      osImageName: 'Debian 13',
    });
  });

  it('prefers the city of the answer and keeps unknown places', () => {
    const at = (location: { name: string; city?: string }) =>
      toServerMetadata({ id: 1, name: 'a', status: 'off', location, image: null });

    expect(at({ name: 'xyz1', city: 'Somewhere' })).toEqual({ location: 'xyz1', locationName: 'Somewhere' });
    expect(at({ name: 'xyz1' })).toEqual({ location: 'xyz1', locationName: 'xyz1' });
  });
});
