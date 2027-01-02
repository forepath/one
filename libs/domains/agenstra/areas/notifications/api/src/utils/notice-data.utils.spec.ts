import { noticeKey, textOf } from './notice-data.utils';

describe('textOf', () => {
  it('only reads texts', () => {
    expect([textOf({ a: 'x' }, 'a'), textOf({ a: 1 }, 'a'), textOf({}, 'a')]).toEqual(['x', '', '']);
  });
});

describe('noticeKey', () => {
  const key = noticeKey('agent_task_run.failed', 'taskId');

  it('names the problem', () => {
    expect(key({ taskId: 'task-1' })).toBe('agent_task_run.failed:task-1');
  });

  it('has none without a value', () => {
    expect([key({}), key({ taskId: '' }), key({ taskId: 1 })]).toEqual([null, null, null]);
  });
});
