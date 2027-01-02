import type { HttpException } from '@nestjs/common';

import { assertTarget, conflict, hostnameTaken, refusedChange } from './app-store-conflicts.utils';
import { SwarmChangeConflict } from './swarms/swarm-change-conflict.utils';

const answerOf = (work: () => unknown): object => {
  try {
    work();
  } catch (error) {
    return (error as HttpException).getResponse() as object;
  }

  throw new Error('not refused');
};

describe('conflicts of the Application Store', () => {
  it('carry a code for the console', () => {
    expect(conflict('SOME_CODE', 'Some text', { more: 1 }).getResponse()).toEqual({
      statusCode: 409,
      error: 'Conflict',
      code: 'SOME_CODE',
      message: 'Some text',
      more: 1,
    });
    expect(hostnameTaken('a.de').getResponse()).toMatchObject({
      issues: [{ key: 'http', message: 'a.de is already used on this server' }],
    });
  });

  it('tell which place a template is made for', () => {
    const manifest = { targets: ['server'] } as never;

    expect(() => assertTarget(manifest, 'server')).not.toThrow();
    expect(answerOf(() => assertTarget(manifest, 'swarm'))).toMatchObject({
      message: 'This version of the application cannot run in a swarm',
    });
  });

  it.each([
    ['name_taken', 'An application with this name is already installed in this swarm'],
    ['hostname_taken', 'a.de is already used on this server'],
    ['entry_changed', 'The server for the web addresses of the swarm was changed meanwhile: try again'],
    ['busy', 'Another change of this application is in progress'],
  ] as const)('answer a faster request (%s)', (reason, message) => {
    expect(answerOf(() => refusedChange(new SwarmChangeConflict(reason, 'a.de')))).toMatchObject({ message });
  });

  it('leave other errors as they are', () => {
    const error = new Error('broken');

    expect(() => refusedChange(error)).toThrow(error);
  });
});
