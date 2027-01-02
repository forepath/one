import type { AgentEventEnvelope, SuccessResponse } from '@forepath/agenstra/frontend/data-access-agent-console';

import { createSampleAssistant } from '../contributors/testing/sample-assistant.testing';
import { registerToolCallUis } from '../contributors/tool-calls.registry';

import {
  collectAnsweredQuestionIdsFromChatEvents,
  collectAnsweredQuestionIdsFromChatMessages,
  consolidateConsecutiveInteractionQueryTimelineRows,
  consolidateConsecutiveThinkingTimelineRows,
  mapForwardedChatEventToDisplayRow,
  mapForwardedChatEventsToDisplayRows,
} from './agent-chat-event-display';

function successEnvelope(data: AgentEventEnvelope): SuccessResponse<AgentEventEnvelope> {
  return {
    success: true,
    data,
    timestamp: new Date().toISOString(),
  };
}

beforeAll(() => registerToolCallUis([createSampleAssistant()]));

afterAll(() => registerToolCallUis([]));

describe('agent-chat-event-display', () => {
  it('maps toolCall with object args to readable summary', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-1',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-04-08T12:00:00.000Z',
        kind: 'toolCall',
        payload: {
          toolCallId: 't1',
          name: 'read',
          status: 'started',
          args: { path: '/app/README.md', offset: 0 },
        },
      }),
      timestamp: 1000,
    });

    expect(row).not.toBeNull();

    if (row === null) {
      throw new Error('expected row');
    }

    expect(row.summaryTitle).toBe('Read');
    expect(row.summaryBody).toContain('started');
    expect(row.summaryBody).toContain('t1');
    expect(row.summaryBody).toContain('README');
    expect(row.detailJson).toContain('"kind": "toolCall"');
    expect(row.detailJson).toContain('"path": "/app/README.md"');
  });

  it('maps toolResult with object result to readable summary (not [object Object])', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-2',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 2,
        timestamp: '2026-04-08T12:00:01.000Z',
        kind: 'toolResult',
        payload: {
          toolCallId: 't1',
          name: 'bash',
          isError: false,
          result: { output: 'hello\n', exit: 0, metadata: { foo: 'bar' } },
        },
      }),
      timestamp: 1001,
    });

    expect(row).not.toBeNull();

    if (row === null) {
      throw new Error('expected row');
    }

    expect(row.summaryBody).toContain('Success');
    expect(row.summaryBody).toContain('hello');
    expect(row.summaryBody).not.toBe('[object Object]');
    expect(row.badgeColor).toBe('success');
  });

  it('returns null for non-success payloads', () => {
    expect(
      mapForwardedChatEventToDisplayRow({
        payload: { success: false, error: { message: 'x' }, timestamp: '' },
        timestamp: 1,
      }),
    ).toBeNull();
  });

  it('consolidateConsecutiveThinkingTimelineRows merges adjacent thinking rows', () => {
    const merged = consolidateConsecutiveThinkingTimelineRows([
      {
        trackId: 'a',
        kind: 'thinking',
        kindLabel: 'Thinking',
        summaryTitle: 'Thinking',
        summaryBody: 'First chunk',
        badgeColor: 'light',
        detailJson: '{"a":1}',
        popoverPlainDetail: 'First chunk full',
        displayTimestampMs: 1,
      },
      {
        trackId: 'b',
        kind: 'thinking',
        kindLabel: 'Thinking',
        summaryTitle: 'Thinking',
        summaryBody: ' second chunk',
        badgeColor: 'light',
        detailJson: '{"b":2}',
        popoverPlainDetail: 'Second chunk full',
        displayTimestampMs: 2,
      },
      {
        trackId: 'c',
        kind: 'toolCall',
        kindLabel: 'Tool',
        summaryTitle: 'Tool: read',
        summaryBody: 'started',
        badgeColor: 'info',
        detailJson: '{}',
        displayTimestampMs: 3,
      },
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]?.kind).toBe('thinking');
    expect(merged[0]?.summaryBody).toContain('First chunk');
    expect(merged[0]?.summaryBody).toContain('second chunk');
    expect(merged[0]?.detailJson).toContain('---');
    expect(merged[0]?.popoverPlainDetail).toBe('First chunk full\nSecond chunk full');
    expect(merged[1]?.kind).toBe('toolCall');
  });

  it('consolidateConsecutiveInteractionQueryTimelineRows merges adjacent interactionQuery rows', () => {
    const merged = consolidateConsecutiveInteractionQueryTimelineRows([
      {
        trackId: 'a',
        kind: 'interactionQuery',
        kindLabel: 'Interaction',
        summaryTitle: 'Query',
        summaryBody: 'First',
        badgeColor: 'light',
        detailJson: '{"a":1}',
        popoverPlainDetail: 'First full',
        displayTimestampMs: 1,
      },
      {
        trackId: 'b',
        kind: 'interactionQuery',
        kindLabel: 'Interaction',
        summaryTitle: 'Query',
        summaryBody: 'Second',
        badgeColor: 'light',
        detailJson: '{"b":2}',
        popoverPlainDetail: 'Second full',
        displayTimestampMs: 2,
      },
      {
        trackId: 'c',
        kind: 'toolCall',
        kindLabel: 'Tool',
        summaryTitle: 'Tool: read',
        summaryBody: 'started',
        badgeColor: 'info',
        detailJson: '{}',
        displayTimestampMs: 3,
      },
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]?.kind).toBe('interactionQuery');
    expect(merged[0]?.summaryBody).toContain('First');
    expect(merged[0]?.summaryBody).toContain('Second');
    expect(merged[0]?.popoverPlainDetail).toBe('First full\nSecond full');
    expect(merged[1]?.kind).toBe('toolCall');
  });

  it('maps thinking chatEvent to popoverPlainDetail with full phase text', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-th',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-04-08T12:00:00.000Z',
        kind: 'thinking',
        payload: { phase: 'Planning the refactor across modules' },
      }),
      timestamp: 1000,
    });

    expect(row).not.toBeNull();

    if (row === null) {
      throw new Error('expected row');
    }

    expect(row.popoverPlainDetail).toBe('Planning the refactor across modules');
    expect(row.detailJson).toContain('"kind": "thinking"');
  });

  it('maps interactionQuery chatEvent to popoverPlainDetail with full query text', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-iq',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-04-08T12:00:00.000Z',
        kind: 'interactionQuery',
        payload: { type: 'interaction_query', query: 'Which files should I edit?' },
      }),
      timestamp: 1000,
    });

    expect(row).not.toBeNull();

    if (row === null) {
      throw new Error('expected row');
    }

    expect(row.popoverPlainDetail).toBe('Which files should I edit?');
    expect(row.detailJson).toContain('"kind": "interactionQuery"');
  });

  it('maps question chatEvent with prompt, options, and questionInteraction', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-q',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-04-08T12:00:00.000Z',
        kind: 'question',
        payload: {
          type: 'question',
          subtype: 'question',
          questionId: 'q_1',
          prompt: 'Pick a color',
          options: [
            { id: 'red', label: 'Red' },
            { id: 'blue', label: 'Blue' },
          ],
          session_id: 'ses_1',
        },
      }),
      timestamp: 1000,
    });

    expect(row).not.toBeNull();

    if (row === null) {
      throw new Error('expected row');
    }

    expect(row.summaryBody).toContain('Pick a color');
    expect(row.questionInteraction).toEqual({
      questionId: 'q_1',
      prompt: 'Pick a color',
      options: [
        { id: 'red', label: 'Red' },
        { id: 'blue', label: 'Blue' },
      ],
      allowMultiple: false,
      sessionId: 'ses_1',
      replyKind: 'question',
    });
  });

  it('suppresses duplicate question toolCall/toolResult frames', () => {
    expect(
      mapForwardedChatEventToDisplayRow({
        payload: successEnvelope({
          eventId: 'ev-qt',
          agentId: 'a1',
          correlationId: 'c1',
          sequence: 1,
          timestamp: '2026-04-08T12:00:00.000Z',
          kind: 'toolCall',
          payload: {
            type: 'tool_call',
            toolCallId: 'call_q',
            name: 'question',
            status: 'running',
            args: { questions: [{ question: 'Pick a color' }] },
          },
        }),
        timestamp: 1000,
      }),
    ).toBeNull();

    expect(
      mapForwardedChatEventToDisplayRow({
        payload: successEnvelope({
          eventId: 'ev-qr',
          agentId: 'a1',
          correlationId: 'c1',
          sequence: 2,
          timestamp: '2026-04-08T12:00:01.000Z',
          kind: 'toolResult',
          payload: {
            type: 'tool_result',
            toolCallId: 'call_q',
            name: 'question',
            result: 'Red',
            isError: false,
          },
        }),
        timestamp: 1001,
      }),
    ).toBeNull();
  });

  it('classifies per_ questionIds as permission replies even without subtype', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-per',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-04-08T12:00:00.000Z',
        kind: 'question',
        payload: {
          questionId: 'per_abc123',
          prompt: 'bash',
          options: [
            { id: 'once', label: 'Allow once' },
            { id: 'always', label: 'Allow always' },
            { id: 'reject', label: 'Reject' },
          ],
        },
      }),
      timestamp: 1000,
    });

    expect(row?.questionInteraction?.replyKind).toBe('permission');
  });

  it('classifies Agenstra context access prompts as permission replies', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-ctx',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-04-08T12:00:00.000Z',
        kind: 'question',
        payload: {
          questionId: 'ctx_0123456789abcdef01234567',
          prompt: 'The agent requests access to additional context: ticket abcd1234 "Billing".',
          subtype: 'context_access',
          options: [
            { id: 'once', label: 'Allow once' },
            { id: 'always', label: 'Allow for this chat' },
            { id: 'reject', label: 'Deny' },
          ],
        },
      }),
      timestamp: 1000,
    });

    expect(row?.questionInteraction).toMatchObject({
      questionId: 'ctx_0123456789abcdef01234567',
      replyKind: 'permission',
      options: [
        { id: 'once', label: 'Allow once' },
        { id: 'always', label: 'Allow for this chat' },
        { id: 'reject', label: 'Deny' },
      ],
    });
  });

  it('classifies Agenstra content change prompts as permission replies', () => {
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-chg',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-11-03T12:00:00.000Z',
        kind: 'question',
        payload: {
          questionId: 'ctx_chg_0123456789abcdef01234567',
          prompt: 'The agent wants to comment on ticket abcd1234 "Billing".\nComment:\nDone.',
          subtype: 'context_change',
          options: [
            { id: 'once', label: 'Allow once' },
            { id: 'always', label: 'Allow for this chat' },
            { id: 'reject', label: 'Deny' },
          ],
        },
      }),
      timestamp: 1000,
    });

    expect(row?.questionInteraction).toMatchObject({
      questionId: 'ctx_chg_0123456789abcdef01234567',
      replyKind: 'permission',
      prompt: expect.stringContaining('Comment:\nDone.'),
    });
  });

  it('classifies Agenstra deployment action prompts as permission replies (once / for this chat / reject)', () => {
    const options = [
      { id: 'once', label: 'Allow once' },
      { id: 'always', label: 'Allow for this chat' },
      { id: 'reject', label: 'Deny' },
    ];
    const row = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-dep',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 1,
        timestamp: '2026-11-03T12:00:00.000Z',
        kind: 'question',
        payload: {
          questionId: 'ctx_dep_0123456789abcdef01234567',
          prompt: 'The agent wants to start a run of the deployment workflow "Deploy API" (org/api, branch main).',
          subtype: 'context_deployment',
          options,
        },
      }),
      timestamp: 1000,
    });

    expect(row?.questionInteraction).toMatchObject({
      questionId: 'ctx_dep_0123456789abcdef01234567',
      replyKind: 'permission',
      options,
      prompt: expect.stringContaining('Deploy API'),
    });

    // The id prefix alone is enough (older manager builds without the subtype).
    const withoutSubtype = mapForwardedChatEventToDisplayRow({
      payload: successEnvelope({
        eventId: 'ev-dep-2',
        agentId: 'a1',
        correlationId: 'c1',
        sequence: 2,
        timestamp: '2026-11-03T12:00:01.000Z',
        kind: 'question',
        payload: { questionId: 'ctx_dep_abcdef', prompt: 'Cancel run #42?', options },
      }),
      timestamp: 1001,
    });

    expect(withoutSubtype?.questionInteraction?.replyKind).toBe('permission');
  });

  it('mapForwardedChatEventsToDisplayRows merges consecutive toolCall and toolResult with same id', () => {
    const rows = mapForwardedChatEventsToDisplayRows([
      {
        payload: successEnvelope({
          eventId: 'tc',
          agentId: 'a',
          correlationId: 'c',
          sequence: 0,
          timestamp: '2026-04-08T12:00:00.000Z',
          kind: 'toolCall',
          payload: { toolCallId: 't1', name: 'read', status: 'started', args: {} },
        }),
        timestamp: 10,
      },
      {
        payload: successEnvelope({
          eventId: 'tr',
          agentId: 'a',
          correlationId: 'c',
          sequence: 1,
          timestamp: '2026-04-08T12:00:01.000Z',
          kind: 'toolResult',
          payload: { toolCallId: 't1', name: 'read', isError: false, result: 'done' },
        }),
        timestamp: 11,
      },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe('toolCall');
    expect(rows[0]?.toolName).toBe('read');
    expect(rows[0]?.badgeColor).toBe('success');
    expect(rows[0]?.toolPair?.callDetailJson).toBeDefined();
    expect(rows[0]?.toolPair?.resultDetailJson).toBeDefined();
  });

  it('coalesces started+inProgress toolCalls before pairing so awaiting-result is not left behind', () => {
    const rows = mapForwardedChatEventsToDisplayRows([
      {
        payload: successEnvelope({
          eventId: 'tc1',
          agentId: 'a',
          correlationId: 'c',
          sequence: 0,
          timestamp: '2026-04-08T12:00:00.000Z',
          kind: 'toolCall',
          payload: { toolCallId: 't1', name: 'shell', status: 'started', args: {} },
        }),
        timestamp: 10,
      },
      {
        payload: successEnvelope({
          eventId: 'tc2',
          agentId: 'a',
          correlationId: 'c',
          sequence: 1,
          timestamp: '2026-04-08T12:00:01.000Z',
          kind: 'toolCall',
          payload: { toolCallId: 't1', name: 'shell', status: 'inProgress', args: {} },
        }),
        timestamp: 11,
      },
      {
        payload: successEnvelope({
          eventId: 'tr',
          agentId: 'a',
          correlationId: 'c',
          sequence: 2,
          timestamp: '2026-04-08T12:00:02.000Z',
          kind: 'toolResult',
          payload: { toolCallId: 't1', name: 'shell', isError: false, result: { stdout: 'ok' } },
        }),
        timestamp: 12,
      },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe('toolCall');
    expect(rows[0]?.toolPair?.outcome).toBe('success');
    expect(rows[0]?.toolPair?.resultDetailJson).toBeDefined();
    expect(rows.filter((r) => r.toolPair?.outcome === 'pending')).toHaveLength(0);
  });

  it('merges toolCall and toolResult with same id when not adjacent in event list', () => {
    const rows = mapForwardedChatEventsToDisplayRows([
      {
        payload: successEnvelope({
          eventId: 'tc',
          agentId: 'a',
          correlationId: 'c',
          sequence: 0,
          timestamp: '2026-04-08T12:00:00.000Z',
          kind: 'toolCall',
          payload: { toolCallId: 't1', name: 'read', status: 'started', args: {} },
        }),
        timestamp: 10,
      },
      {
        payload: successEnvelope({
          eventId: 'st',
          agentId: 'a',
          correlationId: 'c',
          sequence: 1,
          timestamp: '2026-04-08T12:00:00.500Z',
          kind: 'status',
          payload: { message: 'busy' },
        }),
        timestamp: 11,
      },
      {
        payload: successEnvelope({
          eventId: 'tr',
          agentId: 'a',
          correlationId: 'c',
          sequence: 2,
          timestamp: '2026-04-08T12:00:01.000Z',
          kind: 'toolResult',
          payload: { toolCallId: 't1', name: 'read', isError: false, result: 'done' },
        }),
        timestamp: 12,
      },
    ]);

    expect(rows.filter((r) => r.kind === 'toolCall' && r.toolPair?.resultDetailJson)).toHaveLength(1);
    expect(rows.map((r) => r.kind)).toEqual(['toolCall', 'status']);
  });

  it('merges toolResult before toolCall when toolCallId matches', () => {
    const rows = mapForwardedChatEventsToDisplayRows([
      {
        payload: successEnvelope({
          eventId: 'tr',
          agentId: 'a',
          correlationId: 'c',
          sequence: 0,
          timestamp: '2026-04-08T12:00:01.000Z',
          kind: 'toolResult',
          payload: { toolCallId: 't1', name: 'read', isError: false, result: 'first' },
        }),
        timestamp: 11,
      },
      {
        payload: successEnvelope({
          eventId: 'tc',
          agentId: 'a',
          correlationId: 'c',
          sequence: 1,
          timestamp: '2026-04-08T12:00:00.000Z',
          kind: 'toolCall',
          payload: { toolCallId: 't1', name: 'read', status: 'started', args: {} },
        }),
        timestamp: 10,
      },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe('toolCall');
    expect(rows[0]?.toolPair?.resultDetailJson).toBeDefined();
  });

  it('mapForwardedChatEventsToDisplayRows preserves order and filters invalid', () => {
    const rows = mapForwardedChatEventsToDisplayRows([
      {
        payload: successEnvelope({
          eventId: 'e1',
          agentId: 'a',
          correlationId: 'c',
          sequence: 0,
          timestamp: '2026-04-08T12:00:00.000Z',
          kind: 'status',
          payload: { message: 'Working…' },
        }),
        timestamp: 10,
      },
      {
        payload: { success: false, error: { message: 'bad' }, timestamp: '' },
        timestamp: 11,
      },
    ]);

    expect(rows.length).toBe(1);
    expect(rows[0].kind).toBe('status');
  });

  it('collectAnsweredQuestionIdsFromChatEvents reads questionId from status frames', () => {
    const ids = collectAnsweredQuestionIdsFromChatEvents([
      {
        payload: successEnvelope({
          eventId: 'e1',
          agentId: 'a',
          correlationId: 'c',
          sequence: 0,
          timestamp: '2026-04-08T12:00:00.000Z',
          kind: 'question',
          payload: { questionId: 'q_open', prompt: 'still open', options: [] },
        }),
      },
      {
        payload: successEnvelope({
          eventId: 'e2',
          agentId: 'a',
          correlationId: 'c',
          sequence: 1,
          timestamp: '2026-04-08T12:00:01.000Z',
          kind: 'status',
          payload: { message: 'Answered q_done', title: 'Answered', questionId: 'q_done' },
        }),
      },
    ]);

    expect(ids).toEqual(['q_done']);
  });

  it('collectAnsweredQuestionIdsFromChatMessages reads status parts inside agenstra_turn', () => {
    const ids = collectAnsweredQuestionIdsFromChatMessages([
      {
        payload: {
          success: true,
          data: {
            from: 'agent',
            response: {
              type: 'agenstra_turn',
              parts: [
                { type: 'question', questionId: 'q_open', prompt: 'open' },
                { type: 'status', questionId: 'per_1', message: 'Permission per_1: always' },
              ],
            },
          },
        },
      },
    ]);

    expect(ids).toEqual(['q_open', 'per_1']);
  });

  it('collectAnsweredQuestionIdsFromChatMessages marks non-trailing questions as answered', () => {
    const ids = collectAnsweredQuestionIdsFromChatMessages([
      {
        payload: {
          success: true,
          data: {
            from: 'agent',
            response: {
              type: 'agenstra_turn',
              parts: [
                { type: 'question', questionId: 'q_done', prompt: 'Pick' },
                { type: 'result', result: 'Continuing…' },
              ],
            },
          },
        },
      },
      {
        payload: {
          success: true,
          data: {
            from: 'agent',
            response: {
              type: 'agenstra_turn',
              parts: [{ type: 'question', questionId: 'q_still_open', prompt: 'Still waiting' }],
            },
          },
        },
      },
    ]);

    expect(ids).toEqual(['q_done']);
  });
});
