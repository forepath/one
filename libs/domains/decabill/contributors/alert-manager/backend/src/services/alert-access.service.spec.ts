import { ADMIN, ALICE, BOB, NOW } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

describe('AlertAccessService', () => {
  it('hides services of other customers and services without the add-on', async () => {
    const { access, addons } = setup();

    await expect(access.assertService('sub-item-a', 'item-a', ALICE)).resolves.toBeTruthy();
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN)).resolves.toBeTruthy();
    await expect(access.assertService('sub-item-a', 'item-a', BOB)).rejects.toMatchObject({ status: 404 });
    await expect(access.assertService('sub-item-a', 'item-a', {})).rejects.toMatchObject({ status: 404 });
    await expect(access.assertService('sub-item-x', 'item-a', ALICE)).rejects.toMatchObject({ status: 404 });

    addons.splice(0, 1);
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN)).rejects.toMatchObject({ status: 404 });
  });

  it('allows admins to read, but nobody to change a suspended service', async () => {
    const { access, items } = setup();

    (items.get('item-a') as { suspendedAt: Date | null }).suspendedAt = NOW;
    await expect(access.assertService('sub-item-a', 'item-a', ALICE)).rejects.toMatchObject({ status: 403 });
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN)).resolves.toBeTruthy();
    await expect(access.assertService('sub-item-a', 'item-a', ADMIN, { change: true })).rejects.toMatchObject({
      status: 403,
    });
  });
});
