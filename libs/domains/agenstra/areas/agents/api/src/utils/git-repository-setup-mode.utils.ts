import { GitRepositorySetupMode } from '../constants/agents.constants';

export function resolveGitRepositorySetupMode(
  dtoMode?: GitRepositorySetupMode,
  envMode?: string,
): GitRepositorySetupMode {
  if (dtoMode === GitRepositorySetupMode.EMPTY || dtoMode === GitRepositorySetupMode.CLONE) {
    return dtoMode;
  }

  if (envMode === GitRepositorySetupMode.EMPTY) {
    return GitRepositorySetupMode.EMPTY;
  }

  return GitRepositorySetupMode.CLONE;
}
