import { SwarmChangeConflict } from './swarm-change-conflict.utils';

describe('SwarmChangeConflict', () => {
  it('knows the reason and the host name', () => {
    expect(new SwarmChangeConflict('hostname_taken', 'a.de')).toMatchObject({
      reason: 'hostname_taken',
      fqdn: 'a.de',
      message: 'hostname_taken',
    });
  });
});
