import { formatBytes, volumeLabel, weekdayNames } from './backup-format.utils';

describe('backup formats', () => {
  it.each([
    [-5, '0 B'],
    [512, '512 B'],
    [1536, '1.5 KB'],
    [150 * 1024 * 1024, '150 MB'],
    [2048 * 1024 ** 4, '2048 TB'],
  ])('writes %d bytes as %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });

  it('starts the week on Monday', () => {
    const names = weekdayNames('en');

    expect([names.length, names[0], names[6]]).toEqual([7, 'Monday', 'Sunday']);
  });

  it('uses the readable name of a volume if there is one', () => {
    const detail = { volumeLabels: { abc: 'shop_db' } };

    expect([volumeLabel(detail as never, 'abc'), volumeLabel(detail as never, 'data')]).toEqual(['shop_db', 'data']);
  });
});
