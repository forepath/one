import type { Event } from '../types/opencode-sdk.types';

import { eventSessionIdOf } from './opencode-event-session.utils';

describe('eventSessionIdOf', () => {
  const of = (type: string, properties: unknown) => eventSessionIdOf({ type, properties } as unknown as Event);

  it('finds the session wherever the event keeps it', () => {
    expect(of('message.part.updated', { part: { sessionID: 's' } })).toBe('s');
    expect(of('message.updated', { info: { sessionID: 's' } })).toBe('s');
    expect(of('session.idle', { sessionID: 's' })).toBe('s');
    expect(of('question.asked', { sessionID: 's' })).toBe('s');
    expect(eventSessionIdOf({ type: 'permission.v2.asked', data: { sessionID: 's' } } as unknown as Event)).toBe('s');
  });

  it('knows events without a session', () => {
    expect(of('question.asked', {})).toBeUndefined();
    expect(of('file.edited', { file: 'a' })).toBeUndefined();
  });
});
