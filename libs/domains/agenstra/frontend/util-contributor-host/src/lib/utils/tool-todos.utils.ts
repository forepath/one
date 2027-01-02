import type { ToolCall } from '../types/tool-call.types';
import type { ToolEmbedTodo, ToolEmbedTodoStatus, ToolEmbedView } from '../types/tool-embed.types';

import { parseToolDetailRecord } from './tool-call.utils';
import { asRecord, asString, toResultText } from './tool-values.utils';

function normalizeTodoStatus(raw: unknown): ToolEmbedTodoStatus {
  const s = typeof raw === 'string' ? raw.toLowerCase().replace(/-/g, '_') : '';

  if (s === 'pending' || s === 'in_progress' || s === 'completed' || s === 'cancelled') {
    return s;
  }

  if (s === 'complete' || s === 'done') {
    return 'completed';
  }

  if (s === 'canceled') {
    return 'cancelled';
  }

  if (s === 'inprogress' || s === 'running') {
    return 'in_progress';
  }

  return 'unknown';
}

function normalizeTodoItems(raw: unknown): ToolEmbedTodo[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) {
    return undefined;
  }

  const todos: ToolEmbedTodo[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const rec = asRecord(item);

    if (!rec) {
      continue;
    }

    const content = asString(rec['content']) ?? asString(rec['title']) ?? asString(rec['text']) ?? '';

    if (!content.trim()) {
      continue;
    }

    todos.push({
      id: asString(rec['id']) ?? `todo-${i}`,
      content: content.trim(),
      status: normalizeTodoStatus(rec['status']),
    });
  }

  return todos.length > 0 ? todos : undefined;
}

/** Parses lines of a checklist: `[~] Scan auth (high)`. */
function parseTodosFromChecklistText(text: string | undefined): ToolEmbedTodo[] | undefined {
  if (!text?.trim()) {
    return undefined;
  }

  const todos: ToolEmbedTodo[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? '';
    const match = /^\[([ xX~\-✓✗•]|in_progress|pending|completed|cancelled|canceled)\]\s+(.+)$/i.exec(line);

    if (!match) {
      continue;
    }

    const mark = (match[1] ?? '').trim().toLowerCase();
    let content = (match[2] ?? '').trim();

    // Drop trailing `(priority)` from status mapper lines.
    content = content.replace(/\s*\((high|medium|low)\)\s*$/i, '').trim();

    if (!content) {
      continue;
    }

    let status: ToolEmbedTodoStatus = 'pending';

    if (mark === 'x' || mark === '✓' || mark === 'completed' || mark === 'done') {
      status = 'completed';
    } else if (mark === '~' || mark === '•' || mark === 'in_progress' || mark === 'running') {
      status = 'in_progress';
    } else if (mark === '-' || mark === '✗' || mark === 'cancelled' || mark === 'canceled') {
      status = 'cancelled';
    } else if (mark === '' || mark === ' ' || mark === 'pending') {
      status = 'pending';
    } else {
      status = normalizeTodoStatus(mark);
    }

    todos.push({
      id: `todo-line-${i}`,
      content,
      status,
    });
  }

  return todos.length > 0 ? todos : undefined;
}

function parseTodosFromArgsOrResult(args: Record<string, unknown>, result: unknown): ToolEmbedTodo[] | undefined {
  const fromArgs = normalizeTodoItems(args['todos'] ?? args['items']);
  const resultObj = asRecord(result);
  const fromResult =
    normalizeTodoItems(resultObj?.['todos'] ?? resultObj?.['items']) ??
    normalizeTodoItems(Array.isArray(result) ? result : undefined);

  return fromArgs ?? fromResult ?? parseTodosFromChecklistText(toResultText(result));
}

function collectTodosFromRecord(record: Record<string, unknown> | undefined): ToolEmbedTodo[] | undefined {
  if (!record) {
    return undefined;
  }

  const direct =
    normalizeTodoItems(record['todos']) ??
    normalizeTodoItems(record['items']) ??
    normalizeTodoItems(asRecord(record['args'])?.['todos']) ??
    normalizeTodoItems(asRecord(record['input'])?.['todos']);

  if (direct) {
    return direct;
  }

  const message = asString(record['message']) ?? asString(record['result']) ?? asString(record['output']) ?? undefined;

  return parseTodosFromChecklistText(message);
}

/**
 * Builds a todos embed from a status / tool detail JSON blob (structured `todos` or checklist text).
 */
export function buildTodosEmbedFromDetail(detailJson?: string, fallbackText?: string): ToolEmbedView | undefined {
  const root = parseToolDetailRecord(detailJson);
  let todos = collectTodosFromRecord(root);

  if (!todos) {
    // Status envelopes: { kind: 'status', payload: { todos, message } }; payload may not look like a tool.
    try {
      const parsed = detailJson?.trim() ? (JSON.parse(detailJson) as unknown) : undefined;
      const obj = asRecord(parsed);
      const payload = asRecord(obj?.['payload']) ?? asRecord(asRecord(obj?.['data'])?.['payload']);

      todos = collectTodosFromRecord(payload) ?? collectTodosFromRecord(obj);
    } catch {
      // ignore
    }
  }

  todos = todos ?? parseTodosFromChecklistText(fallbackText);

  return todos ? { kind: 'todos', todos } : undefined;
}

/** To-dos of a tool call that reads or writes them. */
export function buildTodosEmbedFromCall({ args, result, title, message }: ToolCall): ToolEmbedView | undefined {
  const todos =
    parseTodosFromArgsOrResult(args, result) ??
    parseTodosFromChecklistText(title) ??
    parseTodosFromChecklistText(message);

  return todos ? { kind: 'todos', todos } : undefined;
}
