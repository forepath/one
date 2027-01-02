import { resolveGitRepositorySetupMode } from './git-repository-setup-mode.utils';

describe('resolveGitRepositorySetupMode', () => {
  it.each([
    ['empty', undefined, 'empty'],
    ['clone', 'empty', 'clone'],
    [undefined, 'empty', 'empty'],
    [undefined, 'EMPTY', 'clone'],
    [undefined, 'unknown', 'clone'],
    [undefined, undefined, 'clone'],
  ] as const)('prefers the request %p to the setting %p', (requested, setting, expected) => {
    expect(resolveGitRepositorySetupMode(requested, setting)).toBe(expected);
  });
});
