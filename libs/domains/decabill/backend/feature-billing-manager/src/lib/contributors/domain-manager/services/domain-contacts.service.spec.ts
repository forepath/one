import type { DomainContactInputDto } from '../dto/domain-manager.dto';

import { DomainContactsService } from './domain-contacts.service';

const DTO: DomainContactInputDto = {
  type: 'person',
  firstName: ' Ada ',
  lastName: 'Lovelace',
  street: 'Street 1',
  postalCode: '12345',
  city: 'Berlin',
  countryCode: 'de',
  phone: '+4930123456',
  email: 'ada@example.com',
};

function setup() {
  const rows: Array<Record<string, any>> = [];
  const contacts = {
    count: jest.fn(async () => rows.length),
    create: jest.fn(async (data: object) => {
      const row = { id: `c${rows.length + 1}`, createdAt: new Date(), ...data };

      rows.push(row);

      return row;
    }),
    save: jest.fn(async (row: object) => row),
    delete: jest.fn(),
    findOwned: jest.fn(
      async (id: string, userId: string) => rows.find((r) => r['id'] === id && r['userId'] === userId) ?? null,
    ),
    findByIds: jest.fn(async (ids: string[]) => rows.filter((row) => ids.includes(row['id']))),
  };
  const domains = { countByContact: jest.fn(async () => 0) };

  return { service: new DomainContactsService(contacts as never, domains as never), contacts, domains, rows };
}

describe('DomainContactsService', () => {
  it('stores trimmed data with a name for lists', async () => {
    const view = await setup().service.create('u1', { ...DTO, extra: { 'us.purpose': ' P1 ', 'bad key!': 'x' } });

    expect(view).toMatchObject({
      label: 'Ada Lovelace',
      firstName: 'Ada',
      countryCode: 'DE',
      extra: { 'us.purpose': 'P1' },
    });
  });

  it('needs the name of an organization', async () => {
    await expect(setup().service.create('u1', { ...DTO, type: 'organization' })).rejects.toMatchObject({ status: 400 });
  });

  it('never touches contacts of others and keeps used ones', async () => {
    const t = setup();
    const { id } = await t.service.create('u1', DTO);

    await expect(t.service.update('u2', id, DTO)).rejects.toMatchObject({ status: 404 });
    await expect(t.service.assertUsable('u2', [id], [])).rejects.toMatchObject({ status: 404 });
    t.domains.countByContact.mockResolvedValue(1);
    await expect(t.service.delete('u1', id)).rejects.toMatchObject({ status: 409 });
    t.domains.countByContact.mockResolvedValue(0);
    await t.service.delete('u1', id);
    expect(t.contacts.delete).toHaveBeenCalledWith(id);
  });

  it('names the fields a registry asks for', async () => {
    const t = setup();
    const { id } = await t.service.create('u1', DTO);

    await expect(
      t.service.assertUsable('u1', [id, null], [{ key: 'vat', label: 'VAT', required: true }]),
    ).rejects.toMatchObject({ response: { contactId: id, fields: [{ key: 'vat', label: 'VAT' }] } });
  });

  it('uses the owner for roles without a contact', async () => {
    const t = setup();
    const { id } = await t.service.create('u1', DTO);
    const ids = { ownerContactId: id, adminContactId: null, techContactId: 'gone', billingContactId: null };
    const contacts = await t.service.forRegistrar(ids);

    expect(contacts?.admin).toBe(contacts?.owner);
    expect(contacts?.tech).toBe(contacts?.owner);
    await expect(t.service.forRegistrar({ ...ids, ownerContactId: 'gone' })).resolves.toBeNull();
  });
});
