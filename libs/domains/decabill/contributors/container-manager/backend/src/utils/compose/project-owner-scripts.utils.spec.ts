import { parseProjectOwners } from './project-owner-scripts.utils';

describe('project-owner-scripts.utils', () => {
  it('reads the owners of a project, or nothing in doubt', () => {
    expect(parseProjectOwners(['application-store/a', 'application-store/a', 'x/b', ''])).toEqual([
      { module: 'application-store', ref: 'a' },
      { module: 'x', ref: 'b' },
    ]);

    for (const lines of [[], [''], ['/'], ['application-store/a', '/'], ['application-store/'], ['a/b/c']]) {
      expect(parseProjectOwners(lines)).toBeNull();
    }
  });
});
