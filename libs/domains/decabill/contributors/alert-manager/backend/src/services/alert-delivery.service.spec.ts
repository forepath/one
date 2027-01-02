import { ALICE, later, NOW } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';
import { AlertDeliveryBusyError } from '../utils/alert-delivery-busy-error.utils';
import { AlertDeliveryRetryError } from '../utils/alert-delivery-retry-error.utils';

jest.mock('@forepath/shared/backend/util-webhook', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-webhook'),
  resolvePublicWebhookAddresses: jest.fn(async () => null),
}));

describe('AlertDeliveryService', () => {
  const withWebhook = async () => {
    const env = setup();
    const url = 'https://hooks.example.com/x';
    const { id } = await env.channelsService.create({ kind: 'webhook', name: 'Ops', url }, ALICE);

    await env.channelsService.test(id, ALICE);

    return { ...env, id, deliveryId: env.deliveries.rows[0]?.id ?? '' };
  };
  /** An alert message (not a test) to a new webhook of a customer. */
  const alertTo = async (env: ReturnType<typeof setup>, userId = 'alice') => {
    const actor = { userId };
    const url = 'https://hooks.example.com/x';
    const { id } = await env.channelsService.create({ kind: 'webhook', name: 'Ops', url }, actor);
    const incident = env.incidents.add({ userId, severity: 'warning', ruleName: 'CPU', startedAt: NOW });

    return {
      id,
      send: async (): Promise<string> => {
        await env.delivery.queueIncident(incident, 'triggered', [id]);

        return env.deliveries.rows.at(-1)?.id ?? '';
      },
      channel: () => env.channels.rows.find((row) => row.id === id),
    };
  };
  const NO_ANSWER = { success: false, errorMessage: 'Webhook delivery timed out' };

  it('signs webhooks and records the result', async () => {
    const { channels, deliveries, delivery, deliveryId, http, id } = await withWebhook();

    await delivery.deliver(deliveryId);
    expect(http.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://hooks.example.com/x',
        headers: expect.objectContaining({ 'Forepath-Signature': expect.any(String), 'Forepath-Event-Id': deliveryId }),
      }),
    );
    expect(deliveries.rows).toMatchObject([{ status: 'sent', httpStatus: 200, attempts: 1 }]);
    expect(channels.rows.find((row) => row.id === id)).toMatchObject({ lastStatus: 'sent', lastError: null });
    await delivery.deliver(deliveryId);
    expect(http.deliver).toHaveBeenCalledTimes(1);
  });

  it('tries three times and keeps answers of the receiver to itself', async () => {
    const env = setup();
    const { deliveries, delivery, http } = env;
    const deliveryId = await (await alertTo(env)).send();

    http.deliver.mockResolvedValue({ success: false, httpStatus: 500, errorMessage: 'internal stack trace' });
    await expect(delivery.deliver(deliveryId)).rejects.toBeInstanceOf(AlertDeliveryRetryError);
    await expect(delivery.deliver(deliveryId)).rejects.toBeInstanceOf(AlertDeliveryRetryError);
    await delivery.deliver(deliveryId);
    expect(deliveries.rows).toMatchObject([{ status: 'failed', error: 'rejected', attempts: 3 }]);
    expect(JSON.stringify(deliveries.rows)).not.toContain('stack');
  });

  it('sends a test once, with a short time limit', async () => {
    const { deliveries, delivery, deliveryId, http, jobs } = await withWebhook();

    http.deliver.mockResolvedValue(NO_ANSWER);
    await delivery.deliver(deliveryId);
    expect(http.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ timeoutMs: 5_000, signal: expect.any(AbortSignal) }),
    );
    expect(deliveries.rows).toMatchObject([{ status: 'failed', error: 'timeout', attempts: 1 }]);
    expect(jobs.enqueue.mock.calls[0]?.[2]).toMatchObject({ attempts: 1 });
  });

  it('runs at most two requests of a customer at once, and others meanwhile', async () => {
    const env = setup();
    const alice = await alertTo(env);
    const bob = await alertTo(env, 'bob');
    const answers: Array<() => void> = [];

    env.http.deliver.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve({ success: true, httpStatus: 200 }))),
    );

    const third = [await alice.send(), await alice.send(), await alice.send()];
    const running = third.slice(0, 2).map((id) => env.delivery.deliver(id));

    await new Promise(setImmediate);
    await expect(env.delivery.deliver(third[2] ?? '')).rejects.toBeInstanceOf(AlertDeliveryBusyError);
    // Waiting is not an attempt.
    expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'queued', attempts: 0 });

    running.push(env.delivery.deliver(await bob.send()));
    await new Promise(setImmediate);
    expect(answers).toHaveLength(3);
    answers.forEach((answer) => answer());
    await Promise.all(running);
    env.http.deliver.mockResolvedValue({ success: true, httpStatus: 200 });
    await env.delivery.deliver(third[2] ?? '');
    expect(env.deliveries.rows.every((row) => row.status === 'sent')).toBe(true);
  });

  it('pauses a channel that never answers until a test arrives', async () => {
    const env = setup();
    const { id, send, channel } = await alertTo(env);

    env.http.deliver.mockResolvedValue(NO_ANSWER);

    for (let message = 0; message < 3; message += 1) {
      expect(channel()?.pausedUntil).toBeNull();
      const deliveryId = await send();

      env.deliveries.patch(deliveryId, { attempts: 2 });
      await env.delivery.deliver(deliveryId);
    }

    await send();
    expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'skipped', error: 'channel_paused' });
    expect((await env.channelsService.list(ALICE)).find((row) => row.id === id)?.pausedUntil).toEqual(
      expect.any(String),
    );

    env.http.deliver.mockResolvedValue({ success: true, httpStatus: 200 });
    await env.channelsService.test(id, ALICE);
    await env.delivery.deliver(env.deliveries.rows.at(-1)?.id ?? '');
    expect(channel()).toMatchObject({ pausedUntil: null, failureCount: 0, lastStatus: 'sent' });
  });

  it('refuses a message over the share before any query', async () => {
    const env = setup();
    const { send } = await alertTo(env);
    const answers: Array<() => void> = [];

    env.http.deliver.mockImplementation(
      () => new Promise((resolve) => answers.push(() => resolve({ success: true, httpStatus: 200 }))),
    );

    const running = [await send(), await send()].map((id) => env.delivery.deliver(id, 'alice'));

    await new Promise(setImmediate);
    expect(env.jobs.enqueue.mock.calls[0]?.[1]).toMatchObject({ shareOf: 'alice' });

    const find = jest.spyOn(env.deliveriesRepository, 'findById');

    await expect(env.delivery.deliver('third', 'alice')).rejects.toBeInstanceOf(AlertDeliveryBusyError);
    expect(find).not.toHaveBeenCalled();
    answers.forEach((answer) => answer());
    await Promise.all(running);
  });

  it('pauses after errors of the server, and a new address does not start from zero', async () => {
    const env = setup();
    const { id, send, channel } = await alertTo(env);
    const fail = async (httpStatus: number) => {
      env.http.deliver.mockResolvedValue({ success: false, httpStatus });
      const deliveryId = await send();

      env.deliveries.patch(deliveryId, { attempts: 2 });
      await env.delivery.deliver(deliveryId);
    };

    await fail(404);
    expect(channel()?.failureCount).toBe(0);

    for (let message = 0; message < 3; message += 1) await fail(503);

    expect(channel()?.pausedUntil).toBeInstanceOf(Date);

    for (let change = 0; change < 5; change += 1) {
      await env.channelsService.update(id, { url: `https://hooks.example.com/${change}` }, ALICE);
      expect(channel()?.pausedUntil).toBeNull();
      await fail(503);
      expect(channel()?.pausedUntil).toBeInstanceOf(Date);
    }

    await env.channelsService.update(id, { url: 'https://hooks.example.com/last' }, ALICE);
    expect(channel()?.pausedUntil).toBeInstanceOf(Date);
  });

  it('counts the messages of a customer over all channels, also deleted ones', async () => {
    const env = setup();

    process.env['BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR'] = '2';

    try {
      const first = await alertTo(env);

      await first.send();
      await first.send();
      await env.channelsService.remove(first.id, ALICE);
      await (await alertTo(env)).send();
      expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'skipped', error: 'rate_limited' });
      await (await alertTo(env, 'bob')).send();
      expect(env.deliveries.rows.at(-1)).toMatchObject({ status: 'queued' });
    } finally {
      delete process.env['BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR'];
    }
  });

  it('does not repeat refused addresses', async () => {
    const { deliveries, delivery, deliveryId, http } = await withWebhook();

    http.deliver.mockResolvedValue({ success: false, errorMessage: 'Webhook URL is not allowed' });
    await delivery.deliver(deliveryId);
    expect(deliveries.rows).toMatchObject([{ status: 'failed', error: 'address_refused', attempts: 1 }]);
  });

  it('leaves messages over the hourly limit out', async () => {
    const { channelsService, deliveries, id } = await withWebhook();

    process.env['BILLING_ALERTS_MESSAGES_PER_HOUR'] = '1';

    try {
      await channelsService.test(id, ALICE);
      expect(deliveries.rows[1]).toMatchObject({ status: 'skipped', error: 'rate_limited' });
    } finally {
      delete process.env['BILLING_ALERTS_MESSAGES_PER_HOUR'];
    }
  });

  it('sends the login email to the current address, and nothing to switched off channels', async () => {
    const { addressEmails, channelsService, check, deliveries, delivery, setCpu } = setup();

    setCpu(95);
    await check();
    await delivery.deliver(deliveries.rows[0]?.id ?? '');
    expect(addressEmails.send).toHaveBeenCalledWith(
      'alert.channel_message',
      expect.objectContaining({ to: 'alice@example.com', language: 'de' }),
    );

    const [login] = await channelsService.list(ALICE);

    await channelsService.update(login?.id ?? '', { enabled: false }, ALICE);
    setCpu(5, later(1));
    await check(later(1));
    expect(deliveries.rows[1]).toMatchObject({ kind: 'resolved', status: 'skipped', error: 'channel_disabled' });
  });
});
