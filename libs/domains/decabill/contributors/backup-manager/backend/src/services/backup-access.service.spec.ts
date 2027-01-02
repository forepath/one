import { accessTo } from '../testing/backup-access.testing';

describe('BackupAccessService', () => {
  it('lets only the owner or an admin in, and only with the active add-on', async () => {
    await expect(accessTo().assertService('sub', 'item', { userId: 'alice' })).resolves.toBeTruthy();
    await expect(accessTo().assertService('sub', 'item', { asAdmin: true })).resolves.toBeTruthy();
    await expect(accessTo().assertService('sub', 'item', { userId: 'bob' })).rejects.toThrow();
    await expect(accessTo().assertService('sub', 'item', {})).rejects.toThrow();
    await expect(accessTo({ module: 'antivirus' }).assertService('sub', 'item', { asAdmin: true })).rejects.toThrow();
  });

  it('compares the owner for admins too when data of a customer goes to a server', async () => {
    await expect(accessTo().assertOwnItem('item', 'alice')).resolves.toBeTruthy();
    await expect(accessTo().assertOwnItem('item', 'bob')).rejects.toThrow();
    await expect(accessTo({ suspended: true }).assertOwnItem('item', 'alice')).rejects.toThrow();
  });

  it('hides resources of other customers', () => {
    expect(() => accessTo().assertOwner({ userId: 'alice' }, { userId: 'bob' }, 'x')).toThrow('x');
    expect(() => accessTo().assertOwner(null, { asAdmin: true }, 'x')).toThrow('x');
    expect(() => accessTo().ownerOf({ userId: 'bob' }, 'alice')).not.toThrow();
    expect(accessTo().ownerOf({ userId: 'bob' }, 'alice')).toBe('bob');
  });

  it('offers the add-on only to customers who can get it, and to administrators', async () => {
    await expect(accessTo({ offered: false }).assertAvailable({ userId: 'alice' })).rejects.toThrow();
    await expect(accessTo({ offered: false }).assertAvailable({ asAdmin: true })).resolves.toBeUndefined();
  });
});
