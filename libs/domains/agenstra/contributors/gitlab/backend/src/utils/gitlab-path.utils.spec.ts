import { conn } from '../testing/gitlab.testing';

import { apiBaseOf, numericId, projectPath } from './gitlab-path.utils';

describe('gitlab-path.utils', () => {
  it('adds the path of the API once', () => {
    expect(apiBaseOf(conn())).toBe('https://gitlab.com/api/v4');
    expect(apiBaseOf(conn({ baseUrl: 'https://git.example.com/api/v4/' }))).toBe('https://git.example.com/api/v4');
  });

  it('takes the id or the path of a project', () => {
    expect(projectPath('5')).toBe('/projects/5');
    expect(projectPath('group/sub/proj')).toBe('/projects/group%2Fsub%2Fproj');

    for (const name of ['', 'single', '../etc']) expect(() => projectPath(name)).toThrow('GitLab repository must be');
  });

  it('only takes numbers as ids', () => {
    expect(numericId(' 7 ', 'Job id')).toBe('7');
    expect(() => numericId('x', 'Job id')).toThrow('Job id is invalid');
  });
});
