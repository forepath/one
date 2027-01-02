import { TerminalsFacade, terminalsReducer } from '@forepath/agenstra/frontend/data-access-agent-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `virtual-desktop` adds to the console. */
export function createVirtualDesktopParts(): ConsoleParts {
  return {
    providers: [TerminalsFacade, provideState('terminals', terminalsReducer)],
  };
}
