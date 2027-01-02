import type { Event } from '../types/opencode-sdk.types';

import {
  buildPermissionPrompt,
  mapPermissionAsked,
  mapPermissionQuestion,
  mapQuestionAsked,
} from './interaction-events.utils';

describe('interaction events', () => {
  const event = (type: string, properties: object) => ({ type, properties }) as unknown as Event;

  it('show each path of a permission once', () => {
    expect(buildPermissionPrompt('edit', 'Edit a.ts', ['a.ts', ' b.ts '], { path: 'b.ts', cwd: '/app' })).toBe(
      'Edit a.ts\nb.ts\n/app',
    );
    expect(buildPermissionPrompt('', '')).toBe('Permission required');
  });

  it('offer three answers to a permission', () => {
    const [question] = mapPermissionAsked(event('permission.v2.asked', { id: 'p', sessionID: 's', action: 'bash' }));

    expect(question).toMatchObject({
      type: 'question',
      subtype: 'permission.v2',
      questionId: 'p',
      session_id: 's',
      result: { permissionType: 'bash' },
    });
    expect((question.options as { id: string }[]).map(({ id }) => id)).toEqual(['once', 'always', 'reject']);
  });

  it('skip permissions nobody could answer', () => {
    expect(
      mapPermissionQuestion({ id: '', prompt: '', permissionType: '', metadata: {}, subtype: 'permission' }),
    ).toEqual([]);
  });

  it('read the options of questions', () => {
    const questions = [{ question: 'Which?', multiple: true, options: [{ label: 'A' }, { id: 'b', label: 'B' }, {}] }];

    expect(mapQuestionAsked(event('question.asked', { id: 'q', sessionID: 's', questions }))[0]).toMatchObject({
      questionId: 'q',
      prompt: 'Which?',
      allowMultiple: true,
      options: [
        { id: 'A', label: 'A' },
        { id: 'b', label: 'B' },
      ],
    });
    expect(mapQuestionAsked(event('question.asked', {}))[0].prompt).toBe('Question');
  });
});
