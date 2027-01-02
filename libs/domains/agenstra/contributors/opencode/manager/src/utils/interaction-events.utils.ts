import type { AgentResponseObject } from '@forepath/agenstra/backend/util-contributor-host';

import type { Event, PermissionReply, QuestionInfo } from '../types/opencode-sdk.types';

const PERMISSION_OPTIONS: Array<{ id: PermissionReply; label: string }> = [
  { id: 'once', label: 'Allow once' },
  { id: 'always', label: 'Allow always' },
  { id: 'reject', label: 'Reject' },
];

function eventPayload(event: Event): Record<string, unknown> {
  if ('properties' in event && event.properties && typeof event.properties === 'object') {
    return event.properties as Record<string, unknown>;
  }

  if ('data' in event && event.data && typeof event.data === 'object') {
    return event.data as Record<string, unknown>;
  }

  return {};
}

function collectPermissionPaths(pattern?: unknown, metadata?: Record<string, unknown>): string[] {
  const out: string[] = [];
  const add = (value: unknown): void => {
    if (typeof value === 'string') {
      const trimmed = value.trim();

      if (trimmed) {
        out.push(trimmed);
      }

      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        add(item);
      }
    }
  };

  add(pattern);

  if (metadata && typeof metadata === 'object') {
    for (const key of ['path', 'filepath', 'file', 'directory', 'dir', 'cwd', 'target', 'patterns', 'resources']) {
      add(metadata[key]);
    }
  }

  return [...new Set(out)];
}

/**
 * Builds a user-visible permission prompt that includes paths / patterns (e.g. the directory).
 */
export function buildPermissionPrompt(
  permissionType: string,
  titleOrFallback: string,
  pattern?: unknown,
  metadata?: Record<string, unknown>,
): string {
  const head = (titleOrFallback || permissionType || 'Permission required').trim();
  const paths = collectPermissionPaths(pattern, metadata).filter((path) => path.length > 0 && !head.includes(path));

  if (paths.length === 0) {
    return head || 'Permission required';
  }

  return `${head}\n${paths.join('\n')}`;
}

export function mapPermissionQuestion(args: {
  id: string;
  sessionID?: string;
  prompt: string;
  permissionType: string;
  pattern?: unknown;
  metadata: Record<string, unknown>;
  subtype: string;
}): AgentResponseObject[] {
  if (!args.id) {
    return [];
  }

  return [
    {
      type: 'question',
      subtype: args.subtype,
      questionId: args.id,
      request_id: args.id,
      prompt: args.prompt,
      options: PERMISSION_OPTIONS,
      session_id: args.sessionID,
      result: {
        title: args.prompt,
        permissionType: args.permissionType,
        pattern: args.pattern,
        metadata: args.metadata,
      },
    },
  ];
}

function mapQuestionOptions(questions: QuestionInfo[]): Array<{ id: string; label: string }> {
  const options: Array<{ id: string; label: string }> = [];

  for (const q of questions) {
    if (!Array.isArray(q.options)) {
      continue;
    }

    for (const opt of q.options) {
      const label = typeof opt.label === 'string' ? opt.label : typeof opt.id === 'string' ? opt.id : '';
      const id = typeof opt.id === 'string' ? opt.id : label;

      if (id && label) {
        options.push({ id, label });
      }
    }
  }

  return options;
}

export function mapPermissionAsked(event: Event): AgentResponseObject[] {
  const payload = eventPayload(event);
  const id = typeof payload.id === 'string' ? payload.id : '';
  const sessionID = typeof payload.sessionID === 'string' ? payload.sessionID : undefined;
  const permissionType =
    typeof payload.permission === 'string'
      ? payload.permission
      : typeof payload.action === 'string'
        ? payload.action
        : 'permission';
  const metadata = (payload.metadata as Record<string, unknown> | undefined) ?? {};
  const pattern = payload.patterns ?? payload.resources ?? payload.pattern;
  const prompt = buildPermissionPrompt(permissionType, permissionType, pattern, metadata);

  return mapPermissionQuestion({
    id,
    sessionID,
    prompt,
    permissionType,
    pattern,
    metadata,
    subtype: event.type === 'permission.v2.asked' ? 'permission.v2' : 'permission',
  });
}

export function mapQuestionAsked(event: Event): AgentResponseObject[] {
  const payload = eventPayload(event);
  const requestId =
    (typeof payload.requestID === 'string' && payload.requestID) ||
    (typeof payload.id === 'string' && payload.id) ||
    '';
  const sessionID = typeof payload.sessionID === 'string' ? payload.sessionID : undefined;
  const questions = Array.isArray(payload.questions) ? (payload.questions as QuestionInfo[]) : [];
  const first = questions[0];
  const prompt =
    (first && typeof first.question === 'string' && first.question) ||
    (first && typeof first.header === 'string' && first.header) ||
    'Question';
  const options = mapQuestionOptions(questions);

  return [
    {
      type: 'question',
      subtype: event.type === 'question.v2.asked' ? 'question.v2' : 'question',
      questionId: requestId,
      request_id: requestId,
      prompt,
      options,
      allowMultiple: first?.multiple === true,
      session_id: sessionID,
      result: { questions },
    },
  ];
}
