import { parseHostKeys } from './backup-host-keys.utils';

describe('host keys', () => {
  it('accepts only real host keys', () => {
    expect(parseHostKeys(`ssh-ed25519 ${'A'.repeat(68)}\nssh-ed25519 $(id)\nfoo bar`)).toEqual([
      `ssh-ed25519 ${'A'.repeat(68)}`,
    ]);
  });
});
