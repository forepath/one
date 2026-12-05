import { isSafeGitRef } from '@forepath/shared/shared/util-security';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { CreateBranchDto, SAFE_GIT_REF_PATTERN } from './create-branch.dto';
import { RebaseDto } from './rebase.dto';

describe('git ref DTO validation', () => {
  const baseBranchErrors = (baseBranch: unknown) =>
    validateSync(plainToInstance(CreateBranchDto, { name: 'topic', baseBranch })).filter(
      (error) => error.property === 'baseBranch',
    );
  const rebaseErrors = (branch: unknown) =>
    validateSync(plainToInstance(RebaseDto, { branch })).filter((error) => error.property === 'branch');
  const unsafe = [
    'main; touch /tmp/pwned',
    '$(id)',
    '`id`',
    '--orphan',
    '-b',
    '.hidden',
    '/abs',
    'a..b',
    'a//b',
    'a/.b',
    'trailing/',
    'trailing.',
    'with space',
    'line\nbreak',
  ];
  const nameErrors = (name: unknown) =>
    validateSync(plainToInstance(CreateBranchDto, { name })).filter((error) => error.property === 'name');

  it.each(['topic', 'feat/new-thing', '  padded  ', 'a_b-c'])('accepts the branch name %p', (name) => {
    expect(nameErrors(name)).toHaveLength(0);
  });

  it.each(['-x', '--upload-pack=sh', '/abs', 'with space', 'a;b', '$(id)', ''])(
    'rejects the branch name %p',
    (name) => {
      expect(nameErrors(name)).not.toHaveLength(0);
    },
  );

  it.each(['main', 'origin/main', 'feat/new-thing', 'release-1.2', 'HEAD'])('accepts %p', (ref) => {
    expect(baseBranchErrors(ref)).toHaveLength(0);
    expect(rebaseErrors(ref)).toHaveLength(0);
  });

  it.each(unsafe)('rejects %p', (ref) => {
    expect(baseBranchErrors(ref)).not.toHaveLength(0);
    expect(rebaseErrors(ref)).not.toHaveLength(0);
  });

  it('rejects overlong refs', () => {
    expect(baseBranchErrors('a'.repeat(256))).not.toHaveLength(0);
  });

  it('keeps baseBranch optional', () => {
    expect(baseBranchErrors(undefined)).toHaveLength(0);
  });

  it('agrees with isSafeGitRef on the sample refs', () => {
    for (const ref of ['main', 'origin/main', ...unsafe]) {
      expect(SAFE_GIT_REF_PATTERN.test(ref)).toBe(isSafeGitRef(ref));
    }
  });
});
