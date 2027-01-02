import { EnvironmentInjector, inject, type Provider } from '@angular/core';
import {
  CONFIGURATION_APPLIED_EVENTS,
  SLASH_COMMAND_LOADER,
  type SlashCommandLoader,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { type Environment, ENVIRONMENT } from '@forepath/agenstra/frontend/util-configuration';
import {
  type AgenstraUi,
  assistantConfigurationUi,
  CODE_EDITOR,
  slashCommandsUi,
} from '@forepath/agenstra/frontend/util-contributor-host';
import { ClipboardService, NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  API_URL,
  CLIPBOARD,
  ContributorInjectorsService,
  listContributions,
  NOTIFY,
} from '@forepath/shared/frontend/util-contributor-ui';
import { combineLatest, from, map, of, switchMap } from 'rxjs';

import { CONTRIBUTOR_UIS } from './contributor-uis.token';

/** Asks every assistant for its commands. */
export function createSlashCommandLoader(uis: readonly AgenstraUi[]): SlashCommandLoader {
  const injectors = inject(ContributorInjectorsService);
  const sources = uis.flatMap((ui) => listContributions(ui, slashCommandsUi).map(({ load }) => ({ ui, load })));

  return (clientId, agentId) => {
    if (sources.length === 0) return of([]);

    return combineLatest(
      sources.map(({ ui, load }) =>
        from(Promise.all([load(), injectors.load(ui)])).pipe(
          switchMap(([source, injector]: [Awaited<ReturnType<typeof load>>, EnvironmentInjector]) =>
            injector.get(source).listCommands(clientId, agentId),
          ),
        ),
      ),
    ).pipe(map((lists) => lists.flat()));
  };
}

/** Everything that contributor libraries may use from this console, and what the console takes from them. */
export function provideContributors(uis: readonly AgenstraUi[]): Provider[] {
  return [
    ContributorInjectorsService,
    { provide: CONTRIBUTOR_UIS, useValue: uis },
    { provide: API_URL, useFactory: ({ console }: Environment) => console.urls.restApi, deps: [ENVIRONMENT] },
    { provide: NOTIFY, useExisting: NotifyService },
    { provide: CLIPBOARD, useExisting: ClipboardService },
    {
      provide: CODE_EDITOR,
      useValue: () =>
        import('../file-editor/monaco-editor-wrapper/monaco-editor-wrapper.component').then(
          ({ MonacoEditorWrapperComponent }) => MonacoEditorWrapperComponent,
        ),
    },
    { provide: SLASH_COMMAND_LOADER, useFactory: () => createSlashCommandLoader(uis) },
    {
      provide: CONFIGURATION_APPLIED_EVENTS,
      useValue: uis
        .flatMap((ui) => listContributions(ui, assistantConfigurationUi))
        .map(({ appliedEvent }) => appliedEvent),
    },
  ];
}
