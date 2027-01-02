import type { Type } from '@angular/core';
import type { Observable } from 'rxjs';

/** Command that somebody can use in the chat. */
export interface SlashCommand {
  /** With the slash in front. */
  name: string;
  description?: string;
  /** Where it comes from. */
  source?: 'command' | 'mcp' | 'skill';
}

export interface SlashCommandSource {
  /** Commands of an environment, by name. Fails when they cannot be found out. */
  listCommands(clientId: string, agentId: string): Observable<SlashCommand[]>;
}

export interface SlashCommandsUi {
  /** Loads a class that the state of the contributor provides. */
  readonly load: () => Promise<Type<SlashCommandSource>>;
}
