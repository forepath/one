import { messageOf } from './agent-manager-messages.utils';

describe('messageOf', () => {
  it('reads the message of an answer', () => {
    expect(messageOf({ message: 'Agent is busy' })).toBe('Agent is busy');
  });

  it.each([null, undefined, {}, '<html>'])('finds none in %j', (data) => {
    expect(messageOf(data)).toBeUndefined();
  });
});
