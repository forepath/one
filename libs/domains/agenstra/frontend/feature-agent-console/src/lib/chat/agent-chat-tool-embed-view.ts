import {
  asRecord,
  asString,
  buildTodosEmbedFromCall,
  buildTodosEmbedFromDetail,
  normalizeToolName,
  parseToolCall,
  toResultText,
  type ToolCall,
  type ToolEmbedView,
  truncateText,
} from '@forepath/agenstra/frontend/util-contributor-host';

import { getToolCallUis, isTodoTool } from '../contributors/tool-calls.registry';

/**
 * Resolves a structured embed for a chat display row (tool pair and/or Todos status).
 */
export function buildChatRowEmbedView(row: {
  kind?: string;
  toolName?: string;
  summaryTitle?: string;
  summaryBody?: string;
  detailJson?: string;
  toolPair?: { callDetailJson?: string; resultDetailJson?: string };
}): ToolEmbedView | undefined {
  if (row.toolPair) {
    const fromTool = buildToolEmbedView(row.toolName, row.toolPair.callDetailJson, row.toolPair.resultDetailJson);

    if (fromTool) {
      return fromTool;
    }
  }

  const title = (row.summaryTitle ?? '').trim().toLowerCase();
  const isTodosStatus = row.kind === 'status' && (title === 'todos' || title === 'todo');

  if (isTodosStatus) {
    return buildTodosEmbedFromDetail(row.detailJson, row.summaryBody);
  }

  // The call shows no to-dos itself: look for them in everything that is stored about it.
  if (isTodoTool(normalizeToolName(row.toolName ?? ''))) {
    return (
      buildTodosEmbedFromDetail(row.toolPair?.callDetailJson, row.summaryBody) ??
      buildTodosEmbedFromDetail(row.toolPair?.resultDetailJson, row.summaryBody) ??
      buildTodosEmbedFromDetail(row.detailJson, row.summaryBody)
    );
  }

  return undefined;
}

/** The view of a tool call, or `undefined` to show it as text. */
export function buildToolEmbedView(
  toolName: string | undefined,
  callDetailJson?: string,
  resultDetailJson?: string,
): ToolEmbedView | undefined {
  const call = parseToolCall(toolName, callDetailJson, resultDetailJson);

  if (!call) return undefined;

  if (isTodoTool(call.name)) return buildTodosEmbedFromCall(call);

  return buildPlatformToolEmbed(call) ?? buildAssistantToolEmbed(call);
}

function buildAssistantToolEmbed(call: ToolCall): ToolEmbedView | undefined {
  for (const { buildEmbed } of getToolCallUis()) {
    const embed = buildEmbed(call);

    if (embed) return embed;
  }

  return undefined;
}

/** Tools of the platform itself (`agenstra_*`), which every assistant can use. */
function buildPlatformToolEmbed(call: ToolCall): ToolEmbedView | undefined {
  switch (call.name) {
    case 'agenstra_handoff_create':
    case 'handoff_create':
      return buildHandoffCreateEmbed(call);
    case 'agenstra_handoff_respond':
    case 'handoff_respond':
      return buildHandoffResponseEmbed(call);
    default:
      return undefined;
  }
}

function buildHandoffResponseEmbed({ args, result, isError }: ToolCall): ToolEmbedView | undefined {
  const response = asString(args['response']);

  if (!response) {
    return undefined;
  }

  const { text, truncated } = truncateText(response, 4_000);

  return {
    kind: 'handoffResponse',
    status: args['status'] === 'failed' ? 'failed' : 'completed',
    response: text,
    truncated,
    isError,
    ...(isError ? { error: toResultText(result) || undefined } : {}),
  };
}

/** Result JSON of `handoff_create` (see the agenstra MCP server): ids of the target agent and its handoff chat. */
function buildHandoffCreateEmbed({ args, result, isError }: ToolCall): ToolEmbedView | undefined {
  let parsed: Record<string, unknown> | undefined;

  if (!isError) {
    parsed =
      asRecord(result) ??
      (() => {
        try {
          return typeof result === 'string' ? asRecord(JSON.parse(result.trim()) as unknown) : undefined;
        } catch {
          return undefined;
        }
      })();
  }

  const title = asString(parsed?.['title']) ?? asString(args['title']) ?? '';
  const messageRaw = asString(args['message']);

  if (!title && !messageRaw && !parsed) {
    return undefined;
  }

  const { text: message, truncated } = truncateText(messageRaw ?? '', 4_000);

  return {
    kind: 'handoff',
    title,
    message: message || undefined,
    truncated,
    handoffId: asString(parsed?.['handoffId']),
    targetAgentId: asString(parsed?.['targetAgentId']) ?? asString(args['targetAgentId']),
    targetAgentName: asString(parsed?.['targetAgentName']),
    targetChatId: asString(parsed?.['targetChatId']),
    isError,
    ...(isError ? { error: toResultText(result) || undefined } : {}),
  };
}
