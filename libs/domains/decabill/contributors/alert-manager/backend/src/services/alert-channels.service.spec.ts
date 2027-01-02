import { resolvePublicWebhookAddresses } from '@forepath/shared/backend/util-webhook';

import { ALICE, BOB, later, ruleInput } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

jest.mock('@forepath/shared/backend/util-webhook', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-webhook'),
  resolvePublicWebhookAddresses: jest.fn(async () => null),
}));

describe('AlertChannelsService', () => {
  const secretUrl = 'https://hooks.example.com/services/top-secret';

  it('starts with the login email, which cannot be deleted', async () => {
    const { channelsService } = setup();
    const [login] = await channelsService.list(ALICE);

    expect(login).toMatchObject({
      kind: 'login_email',
      address: 'alice@example.com',
      isDefault: true,
      confirmed: true,
    });
    await expect(channelsService.remove(login?.id ?? '', ALICE)).rejects.toMatchObject({ status: 409 });
  });

  it('never returns the address of a webhook, and its secret only once', async () => {
    const { auditLog, channelsService, publisher } = setup();
    const created = await channelsService.create({ kind: 'webhook', name: 'Ops', url: secretUrl }, ALICE);

    expect(created.signingSecret).toMatch(/^whsec_/);
    expect(JSON.stringify(created)).not.toContain('top-secret');

    const listed = JSON.stringify(await channelsService.list(ALICE));

    expect(listed).not.toContain('top-secret');
    expect(listed).not.toContain('whsec_');
    expect(JSON.stringify([auditLog.log.mock.calls, publisher.publish.mock.calls])).not.toMatch(/top-secret|whsec_/);

    const rotated = await channelsService.rotateSecret(created.id, ALICE);

    expect(rotated.signingSecret).toMatch(/^whsec_/);
    expect(rotated.signingSecret).not.toBe(created.signingSecret);
  });

  it('refuses addresses inside the network', async () => {
    const { channels, channelsService } = setup();

    jest.mocked(resolvePublicWebhookAddresses).mockRejectedValueOnce(new Error('private'));
    await expect(
      channelsService.create({ kind: 'webhook', name: 'x', url: 'https://10.0.0.1/' }, ALICE),
    ).rejects.toMatchObject({ response: { code: 'address_refused' } });
    expect(channels.rows.filter((row) => row.kind === 'webhook')).toHaveLength(0);
  });

  it('sends a code to other emails and uses them only after confirmation', async () => {
    const { addressEmails, channelsService } = setup();
    const created = await channelsService.create({ kind: 'email', name: 'Ops', email: 'ops@example.com' }, ALICE);
    const [eventType, sent] = addressEmails.send.mock.calls[0] ?? [];

    expect(eventType).toBe('alert.channel_code_requested');
    expect(sent).toMatchObject({ to: 'ops@example.com', language: 'de' });
    expect(created.confirmed).toBe(false);
    await expect(channelsService.test(created.id, ALICE)).rejects.toMatchObject({ status: 409 });
    await expect(channelsService.setDefault(created.id, ALICE)).rejects.toMatchObject({ status: 409 });
    // Nobody can use the form to flood an address.
    await expect(channelsService.requestCode(created.id, ALICE)).rejects.toMatchObject({
      response: { code: 'code_recent' },
    });
    await expect(channelsService.update(created.id, { email: 'b@example.com' }, ALICE)).rejects.toMatchObject({
      response: { code: 'code_recent' },
    });
    expect(addressEmails.send).toHaveBeenCalledTimes(1);

    await expect(channelsService.confirm(created.id, 'WRONG1', ALICE)).rejects.toMatchObject({
      response: { code: 'code_invalid' },
    });
    await expect(channelsService.confirm(created.id, sent.context.code, ALICE)).resolves.toMatchObject({
      confirmed: true,
    });
  });

  it('stops guessing and expires codes', async () => {
    const { addressEmails, channelsService } = setup();
    const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email: 'ops@example.com' }, ALICE);
    const code = addressEmails.send.mock.calls[0]?.[1].context.code as string;
    const expired = { response: { code: 'code_expired' } };

    await expect(channelsService.confirm(id, code, ALICE, later(16))).rejects.toMatchObject(expired);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(channelsService.confirm(id, 'WRONG1', ALICE)).rejects.toMatchObject({
        response: { code: 'code_invalid' },
      });
    }

    await expect(channelsService.confirm(id, code, ALICE)).rejects.toMatchObject(expired);
  });

  it('never confirms an address that was changed meanwhile', async () => {
    const { addressEmails, channels, channelsRepository, channelsService } = setup();
    const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email: 'own@example.com' }, ALICE);
    const code = addressEmails.send.mock.calls[0]?.[1].context.code as string;
    const takeAttempt = channelsRepository.takeConfirmationAttempt;

    // The address changes after the code was read and before the confirmation is written.
    channelsRepository.takeConfirmationAttempt = async (...args) => {
      channels.patch(id, { target: { email: 'stranger@example.com' }, confirmationSentAt: later(1) });

      return await takeAttempt(...args);
    };

    await expect(channelsService.confirm(id, code, ALICE)).rejects.toMatchObject({
      response: { code: 'code_expired' },
    });
    expect(channels.rows.find((row) => row.id === id)?.confirmedAt).toBeNull();
  });

  it('sends one code when two are requested at once', async () => {
    const { addressEmails, channels, channelsService } = setup();
    const { id } = await channelsService.create({ kind: 'email', name: 'Ops', email: 'ops@example.com' }, ALICE);

    channels.patch(id, { confirmationSentAt: later(-5) });

    const results = await Promise.allSettled([
      channelsService.requestCode(id, ALICE),
      channelsService.requestCode(id, ALICE),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(addressEmails.send).toHaveBeenCalledTimes(2);
  });

  it('checks at most two addresses of a customer at once, with a time limit', async () => {
    const { channelsService } = setup();
    const answers: Array<() => void> = [];
    const create = (actor: typeof ALICE) => channelsService.create({ kind: 'slack', name: 'x', url: secretUrl }, actor);
    const resolve = jest.mocked(resolvePublicWebhookAddresses);

    resolve.mockClear();

    for (let index = 0; index < 3; index += 1) {
      resolve.mockImplementationOnce(() => new Promise((done) => answers.push(() => done(null))));
    }

    const running = [create(ALICE), create(ALICE)];

    await new Promise(setImmediate);
    await expect(create(ALICE)).rejects.toMatchObject({ response: { code: 'address_check_busy' } });
    running.push(create(BOB));
    await new Promise(setImmediate);
    expect(resolve).toHaveBeenCalledTimes(3);
    expect(resolve).toHaveBeenCalledWith(secretUrl, expect.any(AbortSignal));
    answers.forEach((answer) => answer());
    await Promise.all(running);
    await expect(create(ALICE)).resolves.toBeTruthy();
  });

  it('refuses names that could fake the text around them', async () => {
    const { channelsService, presetsService, rulesService } = setup();
    const invalid = { response: { code: 'invalid_name' } };

    for (const name of ['a\nb', 'a\u202eb', 'a\u0000b', '  ']) {
      await expect(channelsService.create({ kind: 'slack', name, url: secretUrl }, ALICE)).rejects.toMatchObject(
        invalid,
      );
      await expect(rulesService.create('sub-item-a', 'item-a', ruleInput({ name }), ALICE)).rejects.toMatchObject(
        invalid,
      );
      await expect(presetsService.create({ name, rules: [ruleInput()] } as never, ALICE)).rejects.toMatchObject(
        invalid,
      );
    }
  });

  it('hides channels of others, and needs an offered add-on for changes', async () => {
    const { channelsService, offered } = setup();
    const { id } = await channelsService.create({ kind: 'slack', name: 'Ops', url: secretUrl }, ALICE);

    for (const call of [
      () => channelsService.update(id, { name: 'x' }, BOB),
      () => channelsService.remove(id, BOB),
      () => channelsService.test(id, BOB),
      () => channelsService.setDefault(id, BOB),
      () => channelsService.confirm(id, 'x', BOB),
      () => channelsService.rotateSecret(id, BOB),
      () => channelsService.requestCode(id, BOB),
    ]) {
      await expect(call()).rejects.toMatchObject({ status: 404 });
    }

    offered.value = false;
    await expect(channelsService.create({ kind: 'slack', name: 'x', url: secretUrl }, ALICE)).rejects.toMatchObject({
      status: 403,
    });
  });

  it('falls back to the default channel when a channel in use is deleted', async () => {
    const { channels, channelsService, rules, rulesService } = setup();
    const { id } = await channelsService.create({ kind: 'slack', name: 'Ops', url: secretUrl }, ALICE);

    await channelsService.setDefault(id, ALICE);
    await rulesService.create('sub-item-a', 'item-a', ruleInput({ channelIds: [id] }), ALICE);
    await channelsService.remove(id, ALICE);
    expect(rules.rows[0]?.channelIds).toBeNull();
    expect(channels.rows).toMatchObject([{ kind: 'login_email', isDefault: true }]);
  });

  it('limits the number of channels', async () => {
    const { channelsService } = setup();

    process.env['BILLING_ALERTS_MAX_CHANNELS'] = '1';

    try {
      await channelsService.create({ kind: 'slack', name: 'a', url: secretUrl }, ALICE);
      await expect(channelsService.create({ kind: 'slack', name: 'b', url: secretUrl }, ALICE)).rejects.toMatchObject({
        status: 409,
      });
    } finally {
      delete process.env['BILLING_ALERTS_MAX_CHANNELS'];
    }
  });
});
