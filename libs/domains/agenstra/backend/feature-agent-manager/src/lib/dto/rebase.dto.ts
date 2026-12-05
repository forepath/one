import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

import { MAX_GIT_REF_LENGTH, SAFE_GIT_REF_PATTERN } from './create-branch.dto';

/**
 * DTO for rebasing a branch.
 */
export class RebaseDto {
  /**
   * Branch name to rebase onto.
   */
  @IsNotEmpty({ message: 'Branch is required' })
  @IsString({ message: 'Branch must be a string' })
  @MaxLength(MAX_GIT_REF_LENGTH, { message: `Branch must be at most ${MAX_GIT_REF_LENGTH} characters` })
  @Matches(SAFE_GIT_REF_PATTERN, {
    message: 'Branch may only contain letters, digits, /, _, . and - and must not start with - or .',
  })
  branch!: string;
}
