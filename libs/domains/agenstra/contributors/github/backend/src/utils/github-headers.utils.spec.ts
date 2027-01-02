import { bearerHeaders } from './github-headers.utils';

describe('bearerHeaders', () => {
  it('signs in and asks for a fixed version of the API', () => {
    expect(bearerHeaders('t')).toEqual({
      Authorization: 'Bearer t',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'agenstra-agent-controller',
    });
  });
});
