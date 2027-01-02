import { maskEnvValues } from './env-mask.utils';

describe('maskEnvValues', () => {
  it('masks values but keeps keys and comments', () => {
    expect(maskEnvValues('# db\nDB_PASSWORD=secret\nEMPTY=\n\nPLAIN')).toBe(
      '# db\nDB_PASSWORD=••••••••\nEMPTY=••••••••\n\nPLAIN',
    );
  });
});
