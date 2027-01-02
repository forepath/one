import type { AgentResponseObject } from '@forepath/agenstra/backend/util-contributor-host';

import type { FileDiff, Session, SessionStatus, TodoItem } from '../types/opencode-sdk.types';

function statusTitleForSubtype(subtype: string): string {
  switch (subtype) {
    case 'todo':
      return 'Todos';
    case 'file_edited':
      return 'File';
    case 'patch':
      return 'Patch';
    case 'session_diff':
      return 'Diff';
    case 'session_compacted':
    case 'compaction':
      return 'Compaction';
    case 'command':
      return 'Command';
    case 'vcs_branch':
      return 'Branch';
    case 'permission_replied':
      return 'Permission';
    case 'retry':
    case 'session_retry':
      return 'Retry';
    case 'step':
      return 'Step';
    case 'file_attachment':
      return 'Attachment';
    case 'subagent_session':
      return 'Subagent';
    case 'agent_mention':
      return 'Mention';
    case 'toast_info':
    case 'toast_success':
    case 'toast_warning':
      return 'Notice';
    default:
      return 'Status';
  }
}

export function statusEvent(
  message: string,
  subtype: string,
  extra: Record<string, unknown> = {},
): AgentResponseObject {
  return {
    type: 'status',
    subtype,
    title: statusTitleForSubtype(subtype),
    result: message,
    message,
    ...extra,
  };
}

export function mapSessionStatus(sessionId: string, status: SessionStatus): AgentResponseObject[] {
  if (status.type === 'busy') {
    return [{ type: 'thinking', phase: 'running', session_id: sessionId }];
  }

  if (status.type === 'retry') {
    return [
      statusEvent(`Retry ${status.attempt}: ${status.message}`, 'session_retry', {
        session_id: sessionId,
        attempt: status.attempt,
      }),
    ];
  }

  // idle is also emitted as session.idle; avoid duplicate chat noise
  return [];
}

export function mapSessionDiff(sessionId: string, diff: FileDiff[]): AgentResponseObject[] {
  if (!diff.length) {
    return [];
  }

  const summary = diff
    .slice(0, 8)
    .map((entry) => `${entry.file} (+${entry.additions}/-${entry.deletions})`)
    .join(', ');
  const more = diff.length > 8 ? ` (+${diff.length - 8} more)` : '';

  return [
    statusEvent(`Changed files: ${summary}${more}`, 'session_diff', {
      session_id: sessionId,
      files: diff.map((d) => ({ file: d.file, additions: d.additions, deletions: d.deletions })),
    }),
  ];
}

export function mapTodoUpdated(sessionId: string, todos: TodoItem[]): AgentResponseObject[] {
  if (!todos.length) {
    return [statusEvent('Todos cleared', 'todo', { session_id: sessionId })];
  }

  const lines = todos.map((todo) => {
    const mark =
      todo.status === 'completed' ? 'x' : todo.status === 'in_progress' ? '~' : todo.status === 'cancelled' ? '-' : ' ';

    return `[${mark}] ${todo.content} (${todo.priority})`;
  });

  return [
    statusEvent(lines.join('\n'), 'todo', {
      session_id: sessionId,
      todos,
    }),
  ];
}

export function mapSessionLifecycle(info: Session, eventType: string): AgentResponseObject[] {
  if (!info.parentID && eventType !== 'session.deleted') {
    return [];
  }

  const title = info.title?.trim() || info.id;
  let message: string;
  let subtype = 'subagent_session';

  if (eventType === 'session.created') {
    message = info.parentID ? `Subagent session started: ${title}` : `Session started: ${title}`;
  } else if (eventType === 'session.deleted') {
    message = info.parentID ? `Subagent session ended: ${title}` : `Session ended: ${title}`;
    subtype = info.parentID ? 'subagent_session' : 'session';
  } else {
    if (!info.parentID) {
      return [];
    }

    message = `Subagent session updated: ${title}`;
  }

  return [
    statusEvent(message, subtype, {
      session_id: info.id,
      ...(info.parentID ? { parent_session_id: info.parentID } : {}),
      name: title,
    }),
  ];
}
