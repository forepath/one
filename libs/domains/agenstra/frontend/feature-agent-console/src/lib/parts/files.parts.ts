import {
  createFileOrDirectory$,
  deleteFileOrDirectory$,
  FilesFacade,
  filesReducer,
  listDirectory$,
  moveFileOrDirectory$,
  readFile$,
  writeFile$,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `files` adds to the console. */
export function createFilesParts(): ConsoleParts {
  return {
    providers: [FilesFacade, provideState('files', filesReducer)],
    effects: {
      readFile$,
      writeFile$,
      listDirectory$,
      createFileOrDirectory$,
      deleteFileOrDirectory$,
      moveFileOrDirectory$,
    },
  };
}
