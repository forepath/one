import { InjectionToken } from '@angular/core';
import { type Observable, of } from 'rxjs';

import type { AgentSlashCommand } from '../state/agents/agents.types';

/** Finds the commands that the chat suggests in an environment. Fails when they cannot be found out. */
export type SlashCommandLoader = (clientId: string, agentId: string) => Observable<AgentSlashCommand[]>;

/** From the installed assistants. */
export const SLASH_COMMAND_LOADER = new InjectionToken<SlashCommandLoader>('SLASH_COMMAND_LOADER', {
  providedIn: 'root',
  factory: () => () => of([]),
});

/** Messages of the chat connection that say that an environment uses a new configuration. */
export const CONFIGURATION_APPLIED_EVENTS = new InjectionToken<readonly string[]>('CONFIGURATION_APPLIED_EVENTS', {
  providedIn: 'root',
  factory: () => [],
});
