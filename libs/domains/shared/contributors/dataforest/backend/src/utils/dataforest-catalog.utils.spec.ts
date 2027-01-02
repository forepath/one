import { TEST_DEBIAN, TEST_REGION, testModel } from '../testing/dataforest.testing';

import { imageRefOf, imagesOf, modelsOf, planRefOf, versionOf } from './dataforest-catalog.utils';

describe('modelsOf', () => {
  it('leaves graphics cards, hidden models and unusable names out', () => {
    const region = {
      slug: 'fra01',
      lines: [
        { slug: 'entry', models: [testModel('a'), testModel('b', { gpu: {} }), testModel('../c')] },
        { slug: 'gpu', class: 'gpu', models: [testModel('d')] },
        { slug: 'empty' },
      ],
    };

    expect(modelsOf(region).map(({ line, model }) => [line, model.slug])).toEqual([['entry', 'a']]);
    expect(modelsOf({ slug: 'fra01' })).toEqual([]);
  });
});

describe('planRefOf', () => {
  it('names line and model', () => {
    expect(planRefOf(TEST_REGION, 'entry-c1-m2-s20')).toBe('lines/entry/models/entry-c1-m2-s20');
    expect(() => planRefOf(TEST_REGION, 'hidden')).toThrow('dataforest does not offer hidden in fra01');
  });
});

describe('imageRefOf', () => {
  it('accepts references and canonical ids', () => {
    expect(imageRefOf(TEST_REGION, 'images/any/versions/any-1')).toBe('images/any/versions/any-1');
    expect(imageRefOf(TEST_REGION, 'debian-13')).toBe(TEST_DEBIAN);
    expect(() => imageRefOf(TEST_REGION, 'windows-2025')).toThrow('dataforest offers no image windows-2025');
  });
});

describe('imagesOf', () => {
  const region = (version: object, image = {}) => ({
    slug: 'fra01',
    images: [
      {
        slug: 'rocky-linux',
        name: 'Rocky Linux',
        versions: [{ slug: 'images/rocky-linux/versions/rocky-9', version: '9', ...version }],
        ...image,
      },
    ],
  });

  it('labels an image with its name and version', () => {
    expect(imagesOf(region({ display_name: '9 (Blue Onyx)' }))).toEqual([
      {
        distribution: 'rocky',
        version: '9',
        ref: 'images/rocky-linux/versions/rocky-9',
        label: 'Rocky Linux 9 (Blue Onyx)',
        architectures: ['x86'],
      },
    ]);
  });

  it.each([
    [{ supports_ssh_keys: false }, {}],
    [{ supports_user_data: false }, {}],
    [{ is_selectable: false }, {}],
    [{ os_family: 'windows' }, {}],
    [{ slug: '../x' }, {}],
    [{}, { hardware: 'gpu' }],
    [{}, { is_selectable: false }],
    [{}, { slug: 'other', name: 'Other' }],
  ])('leaves %j of the image %j out', (version, image) => {
    expect(imagesOf(region(version, image))).toEqual([]);
  });

  it('accepts regions without images', () => {
    expect(imagesOf({ slug: 'fra01' })).toEqual([]);
  });
});

describe('versionOf', () => {
  it.each([
    ['ubuntu', { version: 'v2604' }, '26.04'],
    ['ubuntu', { display_name: '24.04 LTS' }, '24.04'],
    ['ubuntu', { version: '12' }, undefined],
    ['debian', { version: '13' }, '13'],
    ['alma', { version: '9.6' }, '9'],
    ['debian', {}, '13'],
  ])('reads the version of %s from %j', (distribution, entry, expected) => {
    const slug = distribution === 'debian' ? TEST_DEBIAN : 'images/x/versions/x';

    expect(versionOf(distribution, { slug, ...entry })).toBe(expected);
  });
});
