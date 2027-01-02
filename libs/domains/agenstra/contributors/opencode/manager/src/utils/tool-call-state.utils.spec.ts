import { createOpenCodeToolCallState } from './tool-call-state.utils';

describe('createOpenCodeToolCallState', () => {
  it('starts empty and knows the prompt', () => {
    expect(createOpenCodeToolCallState()).not.toHaveProperty('promptText');
    expect(createOpenCodeToolCallState('do it')).toEqual({
      emittedCalls: new Set(),
      userMessageIds: new Set(),
      assistantMessageIds: new Set(),
      promptText: 'do it',
    });
  });
});
