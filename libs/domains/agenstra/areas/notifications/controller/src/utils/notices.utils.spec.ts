import { type AgenstraNoticeRule, noticeKey, textOf } from '@agenstra/notifications-api';

import { pickNoticeParams, toInAppNotice } from './notices.utils';

const RUN_KEY = noticeKey('run.failed', 'taskId');
/** Failures stay open, successes of the schedule are routine. */
const RUN: AgenstraNoticeRule = {
  severity: (data) =>
    textOf(data, 'status') === 'failed' ? 'danger' : textOf(data, 'trigger') === 'manual' ? 'success' : null,
  params: ['taskId', 'status'],
  audience: 'workspace',
  limit: { key: (clientId) => `run:${clientId}`, events: 3, windowMs: 1000 },
  resolveKey: (data) => (textOf(data, 'status') === 'failed' ? RUN_KEY(data) : null),
  resolves: (data) => (textOf(data, 'status') === 'succeeded' ? RUN_KEY(data) : null),
  recovery: 'success',
};
const RECOVERY: AgenstraNoticeRule = {
  severity: 'success',
  params: [],
  audience: 'staff',
  resolves: RUN_KEY,
  recoveryOnly: true,
};
const find = (rule: AgenstraNoticeRule, data: Record<string, unknown>, clientId?: string) =>
  toInAppNotice(rule, { type: 'run.completed', scopeKey: 'instance', clientId, data });

describe('toInAppNotice', () => {
  it('only shows the fields of the rule, and the workspace', () => {
    expect(find(RUN, { taskId: 't-1', status: 'failed', output: 'secret' }, 'c-1')).toEqual({
      resolves: undefined,
      message: {
        rooms: ['client:c-1', 'staff:admins'],
        draft: {
          type: 'run.completed',
          severity: 'danger',
          source: 'platform',
          params: { taskId: 't-1', status: 'failed', clientId: 'c-1' },
          resolveKey: 'run.failed:t-1',
        },
        limit: { key: 'run:c-1', events: 3, windowMs: 1000 },
        recoveryOnly: undefined,
      },
    });
  });

  it('finds the workspace in the fields when the event names none', () => {
    expect(find(RUN, { clientId: 'c-2', status: 'failed' })?.message?.rooms).toEqual(['client:c-2', 'staff:admins']);
  });

  it('ends a problem with a notice of its own', () => {
    const notice = find(RUN, { taskId: 't-1', status: 'succeeded', trigger: 'manual' }, 'c-1');

    expect(notice).toMatchObject({ resolves: 'run.failed:t-1', message: { draft: { severity: 'success' } } });
    expect(notice?.message?.recoveryOnly).toBeUndefined();
    expect(notice?.message?.draft).not.toHaveProperty('resolveKey');
  });

  it('only reports routine when it ends a problem, and never limits that', () => {
    const notice = find(RUN, { taskId: 't-1', status: 'succeeded' }, 'c-1');

    expect(notice).toMatchObject({ resolves: 'run.failed:t-1', message: { recoveryOnly: true } });
    expect(notice?.message?.limit).toBeUndefined();
    expect(find(RUN, { status: 'cancelled' }, 'c-1')).toBeNull();
  });

  it('shows some events only as recovery', () => {
    expect(find(RECOVERY, { taskId: 't-1' })?.message?.recoveryOnly).toBe(true);
    expect(find(RECOVERY, {})).toBeNull();
  });
});

describe('pickNoticeParams', () => {
  it('leaves out everything that is not a simple value', () => {
    const data = { a: 'x', b: 1, c: false, d: null, e: {}, f: [1] };

    expect(pickNoticeParams(data, ['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toEqual({ a: 'x', b: 1, c: false, d: null });
  });
});
