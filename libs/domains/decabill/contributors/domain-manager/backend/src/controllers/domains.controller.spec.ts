import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';

import { DomainsController } from './domains.controller';

const REQUEST = { user: { id: 'u1', sid: 'session-1', roles: [UserRole.USER] } } as unknown as RequestWithUser;
const ACTOR = { userId: 'u1' };

describe('DomainsController', () => {
  const serviceOf = <K extends string>(...names: K[]): Record<K, jest.Mock> =>
    Object.fromEntries(names.map((name) => [name, jest.fn(async () => name)])) as unknown as Record<K, jest.Mock>;
  const domains = serviceOf('list', 'get', 'listOperations', 'getOfSubscription', 'refresh');
  const search = serviceOf('listPlans', 'listTlds', 'check', 'listConnectable');
  const changes = serviceOf(
    'setNameservers',
    'setLock',
    'setPrivacy',
    'setDnssec',
    'setContacts',
    'renew',
    'retry',
    'resendVerification',
    'revealAuthCode',
  );
  const contacts = serviceOf('list', 'get', 'create', 'update', 'delete');
  const controller = new DomainsController(domains as never, search as never, changes as never, contacts as never);
  const dto = { enabled: true } as never;

  it('shows only domains of the caller', async () => {
    await controller.list(dto, REQUEST);
    expect(domains.list).toHaveBeenCalledWith(ACTOR, dto);
    await controller.get('d1', REQUEST);
    expect(domains.get).toHaveBeenCalledWith(ACTOR, 'd1');
    await controller.listOperations('d1', REQUEST);
    expect(domains.listOperations).toHaveBeenCalledWith(ACTOR, 'd1');
    await controller.getOfSubscription('s1', REQUEST);
    expect(domains.getOfSubscription).toHaveBeenCalledWith(ACTOR, 's1');
    await controller.refresh('d1', REQUEST);
    expect(domains.refresh).toHaveBeenCalledWith(ACTOR, 'd1');
  });

  it('looks for names and endings', async () => {
    await expect(controller.listPlans()).resolves.toBe('listPlans');
    await controller.listTlds('p1');
    expect(search.listTlds).toHaveBeenCalledWith('p1');
    await controller.check(dto, REQUEST);
    expect(search.check).toHaveBeenCalledWith('u1', dto);
    await controller.listConnectable('a1', REQUEST);
    expect(search.listConnectable).toHaveBeenCalledWith('u1', 'a1');
  });

  it('changes domains of the caller', async () => {
    await controller.setLock('d1', dto, REQUEST);
    expect(changes.setLock).toHaveBeenCalledWith(ACTOR, 'd1', true);
    await controller.setPrivacy('d1', dto, REQUEST);
    expect(changes.setPrivacy).toHaveBeenCalledWith(ACTOR, 'd1', true);

    for (const name of ['setNameservers', 'setDnssec', 'setContacts', 'retry'] as const) {
      await controller[name]('d1', dto, REQUEST);
      expect(changes[name]).toHaveBeenCalledWith(ACTOR, 'd1', dto);
    }

    await controller.renew('d1', REQUEST);
    expect(changes.renew).toHaveBeenCalledWith(ACTOR, 'd1');
    await expect(controller.resendVerification('d1', REQUEST)).resolves.toBeUndefined();
    expect(changes.resendVerification).toHaveBeenCalledWith(ACTOR, 'd1');
  });

  it('confirms the person in this session before the transfer code is shown', async () => {
    await controller.revealAuthCode('d1', dto, REQUEST);

    expect(changes.revealAuthCode).toHaveBeenCalledWith(ACTOR, { userId: 'u1', sid: 'session-1' }, 'd1', dto);
  });

  it('works with the contacts of the caller', async () => {
    await controller.listContacts(REQUEST);
    expect(contacts.list).toHaveBeenCalledWith('u1');
    await controller.getContact('c1', REQUEST);
    expect(contacts.get).toHaveBeenCalledWith('u1', 'c1');
    await controller.createContact(dto, REQUEST);
    expect(contacts.create).toHaveBeenCalledWith('u1', dto);
    await controller.updateContact('c1', dto, REQUEST);
    expect(contacts.update).toHaveBeenCalledWith('u1', 'c1', dto);
    await controller.deleteContact('c1', REQUEST);
    expect(contacts.delete).toHaveBeenCalledWith('u1', 'c1');
  });
});
