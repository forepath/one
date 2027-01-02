import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { AgenstraEventsService, ProviderNoticesService } from '@agenstra/notifications-controller';
import { AGENSTRA_NOTIFICATION_EVENTS } from '@forepath/agenstra/backend/feature-agent-controller';
import type { InAppNotices, PublishedEvent } from '@forepath/notification-delivery-api';
import { Logger } from '@nestjs/common';

import { EVENT_CASES, OTHER_CASES } from './notification-cases.testing';
import { FULL, SPARSE } from './notification-inputs.testing';
import { createNotices, findRecipients } from './notification-services.testing';

/**
 * What goes out for every event: the payload of the webhook, the notice in the consoles and its recipients. The
 * payloads are public. Run with UPDATE_NOTIFICATION_OUTPUTS=1 to record a change that is wanted.
 */
const RECORDED = join(__dirname, 'notification-outputs.testing.json');
const recorded = existsSync(RECORDED) ? (JSON.parse(readFileSync(RECORDED, 'utf8')) as Record<string, unknown>) : {};
const found: Record<string, unknown> = {};
/** As JSON, so that fields without a value count as missing, like in a webhook. */
const record = (key: string, value: unknown): void => {
  expect(found[key]).toBeUndefined();
  found[key] = JSON.parse(JSON.stringify(value));
};
const noticeOf = async (notices: InAppNotices, event: PublishedEvent): Promise<unknown> => {
  const notice = await notices.find(event);

  return notice?.message ? { ...notice, recipients: await findRecipients(notice.message.rooms) } : notice;
};

describe('outputs of the notifications', () => {
  const sent: PublishedEvent[] = [];
  const resolve = jest.fn();
  const events = new AgenstraEventsService({ publish: (event: PublishedEvent) => sent.push(event) } as never);
  const providers = new ProviderNoticesService(events, { resolve } as never);

  beforeAll(() => void jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
  beforeEach(() => {
    sent.length = 0;
    resolve.mockReset().mockResolvedValue(2);
  });

  afterAll(() => {
    if (process.env.UPDATE_NOTIFICATION_OUTPUTS) writeFileSync(RECORDED, `${JSON.stringify(found, null, 2)}\n`);
  });

  it.each([
    ['full', FULL],
    ['sparse', SPARSE],
  ])('sends the same events for %s records', async (variant, inputs) => {
    for (const [name, send] of EVENT_CASES) {
      sent.length = 0;
      send(events, inputs as never);
      expect(sent).toHaveLength(1);
      expect(JSON.stringify(sent)).not.toContain('never');
      record(`${name}: ${variant}`, { event: sent[0], notice: await noticeOf(createNotices(), sent[0]) });
    }
  });

  it.each([
    ['open', 2],
    ['nothing open', 0],
  ])('sends the same events of settings and providers, with %s', async (state, open) => {
    resolve.mockResolvedValue(open);

    for (const [name, send] of OTHER_CASES) {
      sent.length = 0;
      resolve.mockClear();
      send(events, providers);
      await new Promise(setImmediate);

      const notices = await Promise.all(sent.map((event) => noticeOf(createNotices(), event)));

      if (open > 0 || resolve.mock.calls.length > 0)
        record(`${name}${open > 0 ? '' : ` (${state})`}`, { events: sent, notices, resolved: resolve.mock.calls });
    }
  });

  it('shows the same notices in the consoles', async () => {
    const data = {
      ...Object.assign({}, ...Object.values(FULL)),
      ...FULL.taskRun,
      id: 'id-1',
      ticketId: 'ticket-1',
      workflowId: 'workflow-1',
      userId: undefined,
    };
    const variants: Record<string, unknown>[] = [
      ...['success', 'failure', 'timed_out', 'cancelled', 'skipped'].map((conclusion) => ({ ...data, conclusion })),
      ...['succeeded', 'failed', 'timed_out', 'escalated', 'cancelled'].map((status) => ({ ...data, status })),
      { ...data, status: 'succeeded', trigger: 'schedule' },
      { clientId: 'workspace-2' },
      {},
    ];

    for (const type of AGENSTRA_NOTIFICATION_EVENTS) {
      const notices: unknown[] = [];

      for (const variant of variants)
        for (const clientId of ['workspace-1', undefined])
          notices.push(await createNotices().find({ type, scopeKey: 'instance', clientId, data: variant }));

      record(`notices ${type}`, [...new Set(notices.map(summaryOf))]);
    }
  });

  it('has the same catalog', () => {
    record('catalog', AGENSTRA_NOTIFICATION_EVENTS);
    expect(new Set(EVENT_CASES.map(([name]) => name.split(' ')[0])).size).toBeGreaterThan(79);
  });

  it('matches what was recorded', () => {
    if (process.env.UPDATE_NOTIFICATION_OUTPUTS) return;

    expect(found).toEqual(recorded);
    // Also the order of the fields: receivers sign and compare the text of a webhook
    expect(JSON.stringify(found)).toBe(JSON.stringify(recorded));
  });
});

/** One line per notice, without the fields: they are part of the recorded events. */
function summaryOf(notice: unknown): string {
  const { message, resolves, refreshUserId } = (notice ?? {}) as Awaited<ReturnType<InAppNotices['find']>> & object;

  if (!message) return refreshUserId ? `refreshes ${refreshUserId}` : 'nothing';

  const { draft, rooms, limit, recoveryOnly } = message;

  return [
    `${draft.severity} to ${rooms.join(' and ')} with ${Object.keys(draft.params ?? {}).join(' ')}`,
    draft.resolveKey ? `opens ${draft.resolveKey}` : '',
    resolves ? `ends ${resolves}` : '',
    limit ? `at most ${limit.events} in ${limit.windowMs} ms for ${limit.key}` : '',
    recoveryOnly ? 'only as recovery' : '',
  ]
    .filter(Boolean)
    .join(', ');
}
