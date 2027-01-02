import { ALICE, BOB } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

jest.mock('@forepath/shared/backend/util-webhook', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-webhook'),
  resolvePublicWebhookAddresses: jest.fn(async () => null),
}));

describe('AlertLimitsService', () => {
  it('limits codes per address and customer, also when channels are deleted in between', async () => {
    const { addressEmails, channels, channelsService, counters } = setup();
    const createAndDelete = async (email: string, actor = ALICE) => {
      const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email }, actor);

      await channelsService.remove(id, actor);
    };
    const refused = { response: { code: 'code_limit' } };

    await createAndDelete('stranger@example.com');
    await createAndDelete('Stranger+1@example.com');
    await createAndDelete('stranger@example.com', BOB);
    await expect(createAndDelete('stranger+2@example.com')).rejects.toMatchObject(refused);
    await expect(createAndDelete('stranger@example.com', BOB)).rejects.toMatchObject(refused);
    expect(addressEmails.send).toHaveBeenCalledTimes(3);
    expect(channels.rows.filter((row) => row.kind === 'email')).toHaveLength(0);
    expect([...counters.keys()].join()).not.toContain('stranger');

    // Three requests of the customer were counted above.
    for (let index = 0; index < 17; index += 1) await createAndDelete(`other${index}@example.com`);

    await expect(createAndDelete('last@example.com')).rejects.toMatchObject(refused);
  });

  it('counts every spelling of an address as one', async () => {
    const { channels, channelsService } = setup();
    const create = (email: string, actor = ALICE) =>
      channelsService.create({ kind: 'email', name: 'Ops', email }, actor);
    const refused = { response: { code: 'code_limit' } };

    for (const [spellings, extra] of [
      [['a@example.com', 'a@exam\u00adple.com', 'a@\uff45xample.com'], 'a@example.com.'],
      [['j.doe@gmail.com', 'jdoe@googlemail.com', 'jd.oe+x@gmail.com'], 'j.d.o.e@googlemail.com'],
      [['b@example.org', '\uff42@example.org', 'b\u00ad@example.org'], 'B@example.org'],
    ] as Array<[string[], string]>) {
      for (const email of spellings) await create(email);

      await expect(create(extra, BOB)).rejects.toMatchObject(refused);
    }

    expect(channels.rows.filter((row) => row.target.email === 'a@example.com')).toHaveLength(3);
  });

  it('lets nobody use up the codes for the login email of a customer', async () => {
    const { channelsService } = setup();
    const create = (actor: typeof ALICE) =>
      channelsService.create({ kind: 'email', name: 'Ops', email: 'alice@example.com' }, actor);

    for (let index = 0; index < 3; index += 1) await create(BOB);

    await expect(create(BOB)).rejects.toMatchObject({ response: { code: 'code_limit' } });

    for (let index = 0; index < 5; index += 1) await expect(create(ALICE)).resolves.toBeTruthy();
  });
});
