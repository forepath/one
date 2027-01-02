import { backupServiceName, isTruthy, isUsableBackup, publicIpOf } from './backup-access.utils';

describe('helpers about services', () => {
  it('names a service as people know it', () => {
    const item = { id: 'item-1', hostname: ' srv ', displayName: ' Shop ' };

    expect(backupServiceName(item)).toBe('Shop');
    expect(backupServiceName({ ...item, displayName: ' ' })).toBe('srv');
    expect(backupServiceName({ id: 'item-1' }, { number: 'SUB-1' })).toBe('SUB-1');
    expect(backupServiceName({ id: 'item-1' })).toBe('item-1');
  });

  it('takes only an address from the snapshot of the server', () => {
    expect(publicIpOf({ serverInfoSnapshot: { publicIp: ' 192.0.2.1 ' } })).toBe('192.0.2.1');
    expect(publicIpOf({ serverInfoSnapshot: { publicIp: 'evil.example.org' } })).toBeNull();
    expect(publicIpOf({})).toBeNull();
  });

  it('uses finished backups that are not being removed', () => {
    expect(isUsableBackup({ status: 'warning', deleting: false })).toBe(true);
    expect(isUsableBackup({ status: 'succeeded', deleting: true })).toBe(false);
    expect(isUsableBackup({ status: 'failed', deleting: false })).toBe(false);
  });

  it('understands switches of the catalog', () => {
    expect([true, 'true', ' YES ', '1'].every(isTruthy)).toBe(true);
    expect([false, 'false', '', null, 1].some(isTruthy)).toBe(false);
  });
});
