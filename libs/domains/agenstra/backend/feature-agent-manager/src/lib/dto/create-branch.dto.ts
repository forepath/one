import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/**
 * Safe git ref (mirrors `isSafeGitRef` from `@forepath/shared/shared/util-security`): letters, digits, `/ _ . -`,
 * no leading `-` / `.` / `/`, no `..`, `//`, `/.` and no trailing `/` / `.`.
 */
export const SAFE_GIT_REF_PATTERN = /^(?![-./])(?!.*\.\.)(?!.*\/\/)(?!.*\/\.)[A-Za-z0-9/_.-]+(?<![/.])$/;

/** Maximum length of a git ref accepted from API clients. */
export const MAX_GIT_REF_LENGTH = 255;

/**
 * DTO for creating a new branch.
 */
export class CreateBranchDto {
  /**
   * Branch name (will be prefixed with conventional commit prefix if not already present).
   * User can override with custom name.
   */
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty({ message: 'Name is required' })
  @IsString({ message: 'Name must be a string' })
  @MaxLength(MAX_GIT_REF_LENGTH, { message: `Name must be at most ${MAX_GIT_REF_LENGTH} characters` })
  @Matches(/^[A-Za-z0-9_][A-Za-z0-9/_-]*$/, {
    message: 'Branch name may only contain letters, digits, /, _ and - and must not start with - or /',
  })
  name!: string;

  /**
   * Whether to use conventional commit prefix (feat/, fix/, chore/, etc.).
   * If false, use the name as-is.
   */
  @IsOptional()
  @IsBoolean({ message: 'Use conventional prefix must be a boolean' })
  useConventionalPrefix?: boolean;

  /**
   * Conventional commit type (feat, fix, chore, etc.).
   * Only used if useConventionalPrefix is true.
   */
  @IsOptional()
  @IsEnum(['feat', 'fix', 'chore', 'docs', 'style', 'refactor', 'test', 'perf'], {
    message: 'Conventional type must be one of: feat, fix, chore, docs, style, refactor, test, perf',
  })
  conventionalType?: 'feat' | 'fix' | 'chore' | 'docs' | 'style' | 'refactor' | 'test' | 'perf';

  /**
   * Base branch to create from (defaults to current branch).
   */
  @IsOptional()
  @IsString({ message: 'Base branch must be a string' })
  @MaxLength(MAX_GIT_REF_LENGTH, { message: `Base branch must be at most ${MAX_GIT_REF_LENGTH} characters` })
  @Matches(SAFE_GIT_REF_PATTERN, {
    message: 'Base branch may only contain letters, digits, /, _, . and - and must not start with - or .',
  })
  baseBranch?: string;
}
