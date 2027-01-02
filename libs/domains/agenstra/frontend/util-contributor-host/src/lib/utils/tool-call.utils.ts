import type { ToolCall } from '../types/tool-call.types';

import { asRecord, asString } from './tool-values.utils';

/** Arguments that some assistants write next to the name instead of below `args`. */
const TOOL_ARG_KEYS = [
  'command',
  'cmd',
  'workdir',
  'cwd',
  'timeout',
  'filePath',
  'file_path',
  'path',
  'file',
  'offset',
  'limit',
  'pattern',
  'glob',
  'include',
  'query',
  'q',
  'search',
  'url',
  'format',
  'patchText',
  'patch',
  'content',
  'contents',
  'oldString',
  'old_string',
  'newString',
  'new_string',
  'todos',
  'description',
  'prompt',
  'subagent_type',
  'subagentType',
  'agent',
  'name',
  'skill',
  'tool',
  'error',
  'targetAgentId',
  'handoffId',
  'message',
  'response',
] as const;

function pickExisting(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  for (const key of keys) {
    if (source[key] !== undefined && out[key] === undefined) {
      out[key] = source[key];
    }
  }

  return out;
}

/** Unwrap envelope (`payload`) or part root into a flat tool record. */
export function parseToolDetailRecord(detailJson: string | undefined): Record<string, unknown> | undefined {
  if (detailJson === undefined || detailJson.trim().length === 0) {
    return undefined;
  }

  try {
    const root = JSON.parse(detailJson) as unknown;
    let obj = asRecord(root);

    if (!obj) {
      return undefined;
    }

    // SuccessResponse / chatEvent wrappers: { success, data: envelope }
    const data = asRecord(obj['data']);

    if (data && typeof data['kind'] === 'string' && asRecord(data['payload'])) {
      obj = data;
    }

    // Unwrap nested `payload` until tool fields appear (envelope -> tool payload).
    for (let depth = 0; depth < 3; depth++) {
      const nested = asRecord(obj['payload']);

      if (!nested) {
        break;
      }

      const nestedLooksLikeTool =
        nested['args'] !== undefined ||
        nested['input'] !== undefined ||
        nested['rawInput'] !== undefined ||
        nested['result'] !== undefined ||
        nested['output'] !== undefined ||
        typeof nested['name'] === 'string' ||
        typeof nested['tool'] === 'string' ||
        typeof nested['toolCallId'] === 'string';

      if (!nestedLooksLikeTool) {
        break;
      }

      obj = {
        ...pickExisting(obj, [
          'name',
          'args',
          'input',
          'rawInput',
          'result',
          'output',
          'isError',
          'is_error',
          'status',
          'toolCallId',
          'title',
        ]),
        ...nested,
      };
    }

    return obj;
  } catch {
    return undefined;
  }
}

function toArgsRecord(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const asObj = asRecord(value);

  if (asObj) {
    return asObj;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (!trimmed) {
      return undefined;
    }

    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        const parsedObj = asRecord(parsed);

        if (parsedObj) {
          return parsedObj;
        }
      } catch {
        // Treat as a bare shell command / path string below.
      }
    }

    // Some agents send rawInput as a bare command string.
    return { command: trimmed };
  }

  return undefined;
}

function extractArgs(record: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!record) {
    return {};
  }

  const fromArgs =
    toArgsRecord(record['args']) ?? toArgsRecord(record['input']) ?? toArgsRecord(record['rawInput']) ?? {};
  // Some payloads flatten tool fields onto the envelope/part root.
  const fromTop: Record<string, unknown> = {};

  for (const key of TOOL_ARG_KEYS) {
    if (record[key] !== undefined && fromArgs[key] === undefined) {
      fromTop[key] = record[key];
    }
  }

  return { ...fromTop, ...fromArgs };
}

function extractResult(record: Record<string, unknown> | undefined): unknown {
  if (!record) {
    return undefined;
  }

  if (record['result'] !== undefined) {
    return record['result'];
  }

  if (record['output'] !== undefined) {
    return record['output'];
  }

  if (record['rawOutput'] !== undefined) {
    return record['rawOutput'];
  }

  return undefined;
}

function mergeArgSources(
  call: Record<string, unknown> | undefined,
  resultRec: Record<string, unknown> | undefined,
): Record<string, unknown> {
  // Call args win; result may carry input when the provider only emitted tool_result.
  return {
    ...extractArgs(resultRec),
    ...extractArgs(call),
  };
}

function resultIsError(
  call: Record<string, unknown> | undefined,
  result: Record<string, unknown> | undefined,
): boolean {
  for (const rec of [result, call]) {
    if (!rec) {
      continue;
    }

    if (rec['isError'] === true || rec['is_error'] === true) {
      return true;
    }
  }

  return false;
}

/** Names of tools as the parts compare them: small letters and underscores. */
export function normalizeToolName(name: string): string {
  return name.trim().toLowerCase().replace(/-/g, '_').replace(/\s+/g, '_');
}

/** Reads a tool call from what the chat has stored about the call and its answer, or `null` without a name. */
export function parseToolCall(
  toolName: string | undefined,
  callDetailJson?: string,
  resultDetailJson?: string,
): ToolCall | null {
  const call = parseToolDetailRecord(callDetailJson);
  const result = parseToolDetailRecord(resultDetailJson);
  const name =
    toolName?.trim() ||
    asString(call?.['name']) ||
    asString(call?.['tool']) ||
    asString(result?.['name']) ||
    asString(result?.['tool']);

  if (!name) return null;

  return {
    name: normalizeToolName(name),
    args: mergeArgSources(call, result),
    result: extractResult(result) ?? extractResult(call),
    isError: resultIsError(call, result),
    title: asString(result?.['title']) ?? asString(call?.['title']),
    message: asString(call?.['message']) ?? asString(result?.['message']),
  };
}
