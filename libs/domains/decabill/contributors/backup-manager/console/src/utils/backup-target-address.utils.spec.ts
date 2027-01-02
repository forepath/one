import { targetAddress } from './backup-target-address.utils';

describe('targetAddress', () => {
  it('describes where a target is', () => {
    expect(targetAddress({ type: 's3', config: { endpoint: 'https://s3.example.com', bucket: 'b', path: 'x' } })).toBe(
      'https://s3.example.com/b/x',
    );
    expect(targetAddress({ type: 'sftp', config: { host: 'h', port: 23, path: '/b' } })).toBe('h:23/b');
  });
});
