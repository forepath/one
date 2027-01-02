import type { SubtaskPart, ToolPart } from '../types/opencode-parts.types';

import { createOpenCodeToolCallState } from './tool-call-state.utils';
import { mapSubtaskPart, mapToolPart } from './tool-events.utils';

describe('tool events', () => {
  const tool = (name: string, state: object) => ({ id: 'p', callID: 'c', tool: name, state }) as unknown as ToolPart;

  it('report a call once, and its result with the input', () => {
    const state = createOpenCodeToolCallState();
    const running = tool('bash', { status: 'running', input: { command: 'ls' } });

    expect(mapToolPart(running, state)).toEqual([
      { type: 'tool_call', toolCallId: 'c', name: 'bash', status: 'running', args: { command: 'ls' } },
    ]);
    expect(mapToolPart(running, state)).toEqual([]);
    expect(mapToolPart(tool('bash', { status: 'error', input: { command: 'ls' }, error: 'no' }), state)).toEqual([
      { type: 'tool_result', toolCallId: 'c', name: 'bash', result: 'no', isError: true, args: { command: 'ls' } },
    ]);
  });

  it('name the agent of a task and leave questions out', () => {
    const state = createOpenCodeToolCallState();

    expect(
      mapToolPart(tool('task', { status: 'pending', input: { subagent_type: 'review' } }), state)[0],
    ).toMatchObject({
      subtype: 'subagent',
      name: 'subagent',
      args: { agent: 'review' },
    });
    expect(mapToolPart(tool('question', { status: 'running' }), state)).toEqual([]);
  });

  it('read the status of an automation', () => {
    const part = tool('StructuredOutput', { status: 'completed', output: '{"status":"complete"}' });

    expect(mapToolPart(part, createOpenCodeToolCallState())[0].automationTurnStatus).toBe('complete');
  });

  it('report a subtask once', () => {
    const state = createOpenCodeToolCallState();
    const part = { id: 's', agent: 'a', description: 'd', prompt: 'p', sessionID: 'x' } as SubtaskPart;

    expect(mapSubtaskPart(part, state)).toHaveLength(1);
    expect(mapSubtaskPart(part, state)).toEqual([]);
  });
});
