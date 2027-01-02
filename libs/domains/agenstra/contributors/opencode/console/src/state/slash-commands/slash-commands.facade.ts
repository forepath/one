import { Injectable, inject } from '@angular/core';
import type { SlashCommand, SlashCommandSource } from '@forepath/agenstra/frontend/util-contributor-host';
import { catchError, map, type Observable, of, switchMap } from 'rxjs';

import { OpencodeConfigurationService } from '../../services/opencode-configuration.service';
import { mergeSlashCommands, slashCommandsOfConfiguration } from '../../utils/slash-commands.utils';

/** Commands of an environment for the chat. */
@Injectable()
export class SlashCommandsFacade implements SlashCommandSource {
  private readonly service = inject(OpencodeConfigurationService);

  /** Asks the running environment first, because only that knows its skills and MCP prompts. */
  listCommands(clientId: string, agentId: string): Observable<SlashCommand[]> {
    return this.service.listCommands(clientId, agentId).pipe(
      map(({ commands }) => mergeSlashCommands(commands ?? [])),
      catchError(() => of([])),
      switchMap((commands) =>
        commands.length > 0
          ? of(commands)
          : this.service
              .getConfiguration({ layer: 'agent', clientId, agentId })
              .pipe(map((configuration) => slashCommandsOfConfiguration(configuration))),
      ),
    );
  }
}
