import {
  commit$,
  createBranch$,
  deleteBranch$,
  fetch$,
  loadGitBranches$,
  loadGitDiff$,
  loadGitStatus$,
  pull$,
  push$,
  rebase$,
  resolveConflict$,
  stageFiles$,
  switchBranch$,
  unstageFiles$,
  VcsFacade,
  vcsReducer,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `version-control` adds to the console. */
export function createVersionControlParts(): ConsoleParts {
  return {
    providers: [VcsFacade, provideState('vcs', vcsReducer)],
    effects: {
      loadGitStatus$,
      loadGitBranches$,
      loadGitDiff$,
      stageFiles$,
      unstageFiles$,
      commit$,
      push$,
      pull$,
      fetch$,
      rebase$,
      switchBranch$,
      createBranch$,
      deleteBranch$,
      resolveConflict$,
    },
  };
}
