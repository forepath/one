import type { AgentResponseObject } from '@forepath/agenstra/backend/util-contributor-host';

import type { SubtaskPart, ToolPart } from '../types/opencode-parts.types';
import type { OpenCodeToolCallState } from '../types/opencode-turn.types';

export function mapSubtaskPart(part: SubtaskPart, toolState: OpenCodeToolCallState): AgentResponseObject[] {
  const callId = part.id;

  if (!toolState.emittedCalls.has(callId)) {
    toolState.emittedCalls.add(callId);

    return [
      {
        type: 'tool_call',
        subtype: 'subagent',
        toolCallId: callId,
        name: 'subagent',
        status: 'running',
        args: {
          agent: part.agent,
          description: part.description,
          prompt: part.prompt,
        },
        session_id: part.sessionID,
      },
    ];
  }

  return [];
}

export function mapToolPart(part: ToolPart, toolState: OpenCodeToolCallState): AgentResponseObject[] {
  const name = part.tool || 'tool';

  // `question.asked` already drives the interactive Question UI; skip the duplicate tool frames.
  if (name === 'question') {
    return [];
  }

  const callId = part.callID || part.id;
  const state = part.state;
  const isSubagentTask = name === 'task' || name === 'subagent';
  const displayName = isSubagentTask ? 'subagent' : name;
  const subtype = isSubagentTask ? 'subagent' : undefined;
  const enrichedArgs =
    state.input !== undefined
      ? isSubagentTask
        ? {
            ...state.input,
            ...(typeof state.input['subagent_type'] === 'string' ? { agent: state.input['subagent_type'] } : {}),
          }
        : state.input
      : undefined;

  if (state.status === 'completed' || state.status === 'error') {
    const isStructuredOutput =
      displayName.toLowerCase() === 'structuredoutput' || displayName.toLowerCase() === 'structured_output';
    const structuredPayload =
      state.status === 'completed'
        ? (() => {
            const fromOutput =
              typeof state.output === 'string' && state.output.trim().startsWith('{')
                ? (() => {
                    try {
                      return JSON.parse(state.output) as unknown;
                    } catch {
                      return state.output;
                    }
                  })()
                : state.output;

            return fromOutput ?? enrichedArgs;
          })()
        : undefined;

    return [
      {
        type: 'tool_result',
        ...(subtype ? { subtype } : {}),
        toolCallId: callId,
        name: displayName,
        result: state.status === 'completed' ? state.output : state.error,
        isError: state.status === 'error',
        // Keep input on the result so UI embeds work when the call frame was skipped or dropped.
        ...(enrichedArgs !== undefined ? { args: enrichedArgs } : {}),
        ...('title' in state && typeof state.title === 'string' ? { title: state.title } : {}),
        ...(isStructuredOutput && structuredPayload !== undefined
          ? {
              automationTurnStatus:
                typeof structuredPayload === 'object' && structuredPayload && 'status' in (structuredPayload as object)
                  ? (structuredPayload as { status?: unknown }).status
                  : structuredPayload,
            }
          : {}),
      },
    ];
  }

  if (!toolState.emittedCalls.has(callId)) {
    toolState.emittedCalls.add(callId);

    return [
      {
        type: 'tool_call',
        ...(subtype ? { subtype } : {}),
        toolCallId: callId,
        name: displayName,
        status: state.status === 'pending' ? 'pending' : 'running',
        ...(enrichedArgs !== undefined ? { args: enrichedArgs } : {}),
      },
    ];
  }

  return [];
}
