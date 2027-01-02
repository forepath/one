import { sortSettings } from './settings-order.utils';

describe('sortSettings', () => {
  const settings = ['LOGO', 'HOST', 'DUE_DAYS', 'FORMAT', 'PORT'].map((key) => ({ key }));

  it('only moves the settings of the order, among their own places', () => {
    expect(sortSettings(settings, ['DUE_DAYS', 'FORMAT', 'LOGO', 'MISSING']).map(({ key }) => key)).toEqual([
      'DUE_DAYS',
      'HOST',
      'FORMAT',
      'LOGO',
      'PORT',
    ]);
  });

  it('keeps the order without a wish', () => {
    expect(sortSettings(settings)).toEqual(settings);
  });
});
