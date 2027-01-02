import type { Session, SessionStatus } from '../types/opencode-sdk.types';

import {
  mapSessionDiff,
  mapSessionLifecycle,
  mapSessionStatus,
  mapTodoUpdated,
  statusEvent,
} from './status-events.utils';

describe('status events', () => {
  it('have a title by their kind', () => {
    expect(statusEvent('m', 'todo', { a: 1 })).toEqual({
      type: 'status',
      subtype: 'todo',
      title: 'Todos',
      result: 'm',
      message: 'm',
      a: 1,
    });
    expect(statusEvent('m', 'new kind').title).toBe('Status');
  });

  it('say nothing twice when a session is idle', () => {
    expect(mapSessionStatus('s', { type: 'idle' } as SessionStatus)).toEqual([]);
    expect(mapSessionStatus('s', { type: 'busy' } as SessionStatus)).toEqual([
      { type: 'thinking', phase: 'running', session_id: 's' },
    ]);
  });

  it('name at most eight changed files', () => {
    const diff = Array.from({ length: 9 }, (_, i) => ({ file: `f${i}`, additions: 1, deletions: 0 }));

    expect(mapSessionDiff('s', diff as never)[0].message).toMatch(/^Changed files: f0 .*f7 .* \(\+1 more\)$/);
    expect(mapSessionDiff('s', [])).toEqual([]);
  });

  it('mark the state of todos', () => {
    const todos = ['completed', 'in_progress', 'cancelled', 'pending'].map((status) => ({
      content: 'a',
      priority: 'high',
      status,
    }));

    expect(mapTodoUpdated('s', todos as never)[0].message).toBe(
      '[x] a (high)\n[~] a (high)\n[-] a (high)\n[ ] a (high)',
    );
    expect(mapTodoUpdated('s', [])[0].message).toBe('Todos cleared');
  });

  it('report sessions of subagents, and the end of every session', () => {
    const session = { id: 's', title: 'T' } as Session;

    expect(mapSessionLifecycle(session, 'session.created')).toEqual([]);
    expect(mapSessionLifecycle(session, 'session.deleted')[0].message).toBe('Session ended: T');
    expect(mapSessionLifecycle({ ...session, parentID: 'p' }, 'session.created')[0]).toMatchObject({
      message: 'Subagent session started: T',
      parent_session_id: 'p',
    });
  });
});
