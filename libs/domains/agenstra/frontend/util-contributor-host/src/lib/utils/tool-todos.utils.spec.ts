import type { ToolCall } from '../types/tool-call.types';
import type { ToolEmbedView } from '../types/tool-embed.types';

import { buildTodosEmbedFromCall, buildTodosEmbedFromDetail } from './tool-todos.utils';

const call = (more: Partial<ToolCall>): ToolCall => ({
  name: 'todos',
  args: {},
  result: undefined,
  isError: false,
  title: undefined,
  message: undefined,
  ...more,
});
const statesOf = (view: ToolEmbedView | undefined): string[] =>
  view?.kind === 'todos' ? view.todos.map(({ content, status }) => `${content}: ${status}`) : [];

describe('buildTodosEmbedFromCall', () => {
  it('reads the to-dos of the call', () => {
    expect(
      buildTodosEmbedFromCall(
        call({
          args: {
            todos: [
              { id: '1', content: ' Ship ', status: 'in-progress' },
              { title: 'Test', status: 'done' },
              { text: 'Old', status: 'canceled' },
              { content: 'Odd', status: 'later' },
              { content: ' ' },
              'no',
            ],
          },
        }),
      ),
    ).toEqual({
      kind: 'todos',
      todos: [
        { id: '1', content: 'Ship', status: 'in_progress' },
        { id: 'todo-1', content: 'Test', status: 'completed' },
        { id: 'todo-2', content: 'Old', status: 'cancelled' },
        { id: 'todo-3', content: 'Odd', status: 'unknown' },
      ],
    });
  });

  it('reads them from the answer, the title or the message', () => {
    expect(
      statesOf(buildTodosEmbedFromCall(call({ result: { todos: [{ content: 'A', status: 'running' }] } }))),
    ).toEqual(['A: in_progress']);
    expect(statesOf(buildTodosEmbedFromCall(call({ result: '[x] A' })))).toEqual(['A: completed']);
    expect(statesOf(buildTodosEmbedFromCall(call({ title: '[ ] A' })))).toEqual(['A: pending']);
    expect(statesOf(buildTodosEmbedFromCall(call({ message: '[~] A' })))).toEqual(['A: in_progress']);
    expect(buildTodosEmbedFromCall(call({}))).toBeUndefined();
  });
});

describe('buildTodosEmbedFromDetail', () => {
  it('reads a list of check boxes', () => {
    const message = '[x] Done (high)\n[~] Active\n[ ] Waiting\n[-] Dropped\nno entry\n[pending] Later';

    expect(statesOf(buildTodosEmbedFromDetail(JSON.stringify({ kind: 'status', payload: { message } })))).toEqual([
      'Done: completed',
      'Active: in_progress',
      'Waiting: pending',
      'Dropped: cancelled',
      'Later: pending',
    ]);
  });

  it('prefers the stored list, and falls back to the text', () => {
    const todos = [{ id: '1', content: 'A', status: 'pending' }];

    expect(buildTodosEmbedFromDetail(JSON.stringify({ message: '[x] B', todos }))).toEqual({ kind: 'todos', todos });
    expect(statesOf(buildTodosEmbedFromDetail('{broken', '[x] B'))).toEqual(['B: completed']);
    expect(buildTodosEmbedFromDetail('{broken', 'nothing')).toBeUndefined();
    expect(buildTodosEmbedFromDetail()).toBeUndefined();
  });
});
