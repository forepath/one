import {
  IN_APP_MAX_MESSAGE_LENGTH,
  IN_APP_NOTIFICATION_STATE_MAX_IDS,
} from '../constants/in-app-notification.constants';

import { claimEmit, claimState, isStateChange, toSafeEvent } from './in-app-messages.utils';

const ID = '11111111-1111-4111-8111-111111111111';

describe('claims', () => {
  it('sends each event once per server', () => {
    const server = {};

    expect([claimEmit(server, 'a'), claimEmit(server, 'a'), claimEmit({}, 'a')]).toEqual([true, false, true]);
  });

  it('forgets the oldest events after a while', () => {
    const server = {};

    for (let index = 0; index <= 1_000; index++) claimEmit(server, `e${index}`);

    expect(claimEmit(server, 'e1000')).toBe(false);
    expect(claimEmit(server, 'e0')).toBe(true);
  });

  it('relays each state message once per server', () => {
    const server = {};
    const message = {};

    expect([claimState(server, message), claimState(server, message), claimState(server, {})]).toEqual([
      true,
      false,
      true,
    ]);
  });
});

describe('isStateChange', () => {
  it.each([
    [{ action: 'read_all' }, true],
    [{ action: 'cleared' }, true],
    [{ action: 'read', ids: [ID] }, true],
    [{ action: 'resolved', ids: [ID] }, true],
    [{ action: 'removed', ids: [] }, false],
    [{ action: 'read', ids: ['x'] }, false],
    [{ action: 'read', ids: Array(IN_APP_NOTIFICATION_STATE_MAX_IDS + 1).fill(ID) }, false],
    [{ action: 'other', ids: [ID] }, false],
  ])('case %#', (state, expected) => {
    expect(isStateChange(state as never)).toBe(expected);
  });
});

describe('toSafeEvent', () => {
  const event = { id: 'e1', type: 'payment.failed', severity: 'danger', params: { a: 1 }, source: 'platform' };

  it('keeps the id, by which consoles recognise an event', () => {
    expect(toSafeEvent(event)).toMatchObject({ id: 'e1', type: 'payment.failed', params: { a: 1 } });
  });

  it.each([
    [null],
    ['text'],
    [{ ...event, id: '' }],
    [{ ...event, id: 'x'.repeat(65) }],
    [{ ...event, type: undefined }],
    [{ ...event, params: { text: 'x'.repeat(IN_APP_MAX_MESSAGE_LENGTH) } }],
  ])('refuses case %#', (value) => {
    expect(toSafeEvent(value)).toBeNull();
  });
});
