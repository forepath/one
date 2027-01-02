import { volumeIdentity } from './stack-volumes.utils';

describe('stack-volumes.utils', () => {
  it('gives a volume with a name of its own the same identity in every stack', () => {
    const mount = {
      kind: 'volume' as const,
      key: 'data',
      target: '/d',
      readOnly: false,
      path: null,
      volumeName: null as string | null,
      anonymous: false,
    };

    expect(volumeIdentity('shop', mount)).toEqual({ stackName: 'shop', key: 'data' });
    expect(volumeIdentity('shop', { ...mount, volumeName: 'shared' })).toEqual({ stackName: '', key: 'shared' });
  });
});
