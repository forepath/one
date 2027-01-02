import type { Part } from '../types/opencode-parts.types';

import { mapPartUpdated } from './part-events.utils';
import { createOpenCodeToolCallState } from './tool-call-state.utils';

describe('mapPartUpdated', () => {
  const map = (part: object, delta?: string, state = createOpenCodeToolCallState('the prompt')) =>
    mapPartUpdated(part as Part, delta, state);

  it('passes text on, but never the prompt or hidden context', () => {
    const state = createOpenCodeToolCallState('the prompt');

    state.userMessageIds.add('user');
    state.assistantMessageIds.add('own');
    expect(map({ type: 'text', id: 'p', text: 'hello' }, 'hel')).toEqual([
      { type: 'delta', delta: 'hel', part_id: 'p' },
    ]);
    expect(map({ type: 'text', text: 'the prompt' })).toEqual([]);
    expect(map({ type: 'text', text: 'x', messageID: 'user' }, undefined, state)).toEqual([]);
    expect(map({ type: 'text', text: 'the prompt', messageID: 'own' }, undefined, state)).toHaveLength(1);
    expect(map({ type: 'text', text: 'x', synthetic: true })).toEqual([]);
    expect(map({ type: 'text', text: 'a <hidden-context> b' })).toEqual([]);
  });

  it('remembers the usage of a step without showing it', () => {
    const state = createOpenCodeToolCallState();
    const tokens = { input: 1, output: 2, reasoning: 3, cache: { read: 4, write: 5 } };

    expect(map({ type: 'step-finish', tokens, cost: 0.5 }, undefined, state)).toEqual([]);
    expect(state.lastUsage).toEqual({
      inputTokens: 1,
      outputTokens: 2,
      reasoningTokens: 3,
      cacheReadTokens: 4,
      cacheWriteTokens: 5,
      costUsd: 0.5,
    });
  });

  it('finds the message of a failed attempt', () => {
    expect(map({ type: 'retry', attempt: 2, error: { data: { message: 'busy' } } })[0].message).toBe(
      'Retry attempt 2: busy',
    );
    expect(map({ type: 'unknown' })).toEqual([]);
  });
});
