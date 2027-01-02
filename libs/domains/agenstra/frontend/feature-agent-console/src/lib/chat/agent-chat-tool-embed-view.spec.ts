import { createSampleAssistant } from '../contributors/testing/sample-assistant.testing';
import { registerToolCallUis } from '../contributors/tool-calls.registry';

import { buildChatRowEmbedView, buildToolEmbedView } from './agent-chat-tool-embed-view';

const callJson = (name: string, args: Record<string, unknown>): string =>
  JSON.stringify({ kind: 'toolCall', payload: { toolCallId: 't1', name, status: 'completed', args } });
const resultJson = (name: string, result: unknown, isError = false): string =>
  JSON.stringify({ kind: 'toolResult', payload: { toolCallId: 't1', name, isError, result } });

describe('agent-chat-tool-embed-view', () => {
  beforeEach(() => registerToolCallUis([createSampleAssistant()]));

  afterEach(() => registerToolCallUis([]));

  it('returns undefined for unknown tools and calls without details', () => {
    expect(buildToolEmbedView('mystery', callJson('mystery', { x: 1 }))).toBeUndefined();
    expect(buildToolEmbedView('run', '{not-json')).toBeUndefined();
    expect(buildToolEmbedView(undefined)).toBeUndefined();
  });

  it('shows the tools of the assistants the way they want it', () => {
    const view = { kind: 'bash', command: 'ls', output: 'a', truncated: false, isError: true };
    const toolPair = {
      callDetailJson: callJson('run', { command: 'ls' }),
      resultDetailJson: resultJson('run', 'a', true),
    };

    expect(buildToolEmbedView('run', toolPair.callDetailJson, toolPair.resultDetailJson)).toEqual(view);
    expect(buildChatRowEmbedView({ toolName: 'run', toolPair })).toEqual(view);
    registerToolCallUis([]);
    expect(buildChatRowEmbedView({ toolName: 'run', toolPair })).toBeUndefined();
  });

  it('shows the to-dos of a call, also where only its text has them', () => {
    const todos = [{ id: '1', content: 'Ship', status: 'pending' }];

    expect(buildToolEmbedView('plan', callJson('plan', { todos }))).toEqual({ kind: 'todos', todos });
    expect(
      buildChatRowEmbedView({
        toolName: 'Plan',
        summaryBody: '[ ] Ship',
        toolPair: { callDetailJson: callJson('plan', {}) },
      }),
    ).toMatchObject({ kind: 'todos', todos: [{ content: 'Ship', status: 'pending' }] });
    expect(buildChatRowEmbedView({ kind: 'text', summaryBody: '[ ] Ship' })).toBeUndefined();
  });

  it('parses Todos status events from structured todos array', () => {
    const detail = JSON.stringify({
      type: 'status',
      subtype: 'todo',
      title: 'Todos',
      message: '[~] Scan auth (high)\n[ ] Write fix (medium)',
      todos: [
        { id: '1', content: 'Scan auth', status: 'in_progress', priority: 'high' },
        { id: '2', content: 'Write fix', status: 'pending', priority: 'medium' },
      ],
    });
    const view = buildChatRowEmbedView({
      kind: 'status',
      summaryTitle: 'Todos',
      summaryBody: '[~] Scan auth (high)\n[ ] Write fix (medium)',
      detailJson: detail,
    });

    expect(view?.kind).toBe('todos');

    if (view?.kind === 'todos') {
      expect(view.todos).toEqual([
        { id: '1', content: 'Scan auth', status: 'in_progress' },
        { id: '2', content: 'Write fix', status: 'pending' },
      ]);
    }
  });

  it('embeds handoff creations with the target agent and its handoff chat', () => {
    const call = JSON.stringify({
      type: 'tool_call',
      name: 'agenstra_handoff_create',
      args: { targetAgentId: 'agent-b', title: 'Review', message: 'Check the API' },
    });
    const result = JSON.stringify({
      type: 'tool_result',
      name: 'agenstra_handoff_create',
      result: JSON.stringify({
        handoffId: 'h1',
        status: 'pending',
        title: 'Review',
        targetAgentId: 'agent-b',
        targetAgentName: 'Reviewer',
        targetChatId: 'chat-b',
      }),
      isError: false,
    });

    expect(buildToolEmbedView('agenstra_handoff_create', call, result)).toEqual({
      kind: 'handoff',
      title: 'Review',
      message: 'Check the API',
      truncated: false,
      handoffId: 'h1',
      targetAgentId: 'agent-b',
      targetAgentName: 'Reviewer',
      targetChatId: 'chat-b',
      isError: false,
    });
  });

  it('embeds failed handoff creations with the error and without a chat link', () => {
    const result = JSON.stringify({
      type: 'tool_result',
      name: 'agenstra_handoff_create',
      result: 'Target agent not found in this workspace',
      isError: true,
      args: { targetAgentId: 'agent-x', title: 'Review', message: 'm' },
    });

    expect(buildToolEmbedView('agenstra_handoff_create', undefined, result)).toEqual(
      expect.objectContaining({
        kind: 'handoff',
        isError: true,
        error: 'Target agent not found in this workspace',
        targetChatId: undefined,
      }),
    );
  });

  it('embeds handoff responses', () => {
    const call = JSON.stringify({
      name: 'agenstra_handoff_respond',
      args: { handoffId: 'h1', status: 'failed', response: 'No access' },
    });

    expect(buildToolEmbedView('agenstra_handoff_respond', call, undefined)).toEqual({
      kind: 'handoffResponse',
      status: 'failed',
      response: 'No access',
      truncated: false,
      isError: false,
    });
    expect(buildToolEmbedView('agenstra_handoff_respond', JSON.stringify({ name: 'x', args: {} }))).toBeUndefined();
  });
});
