import {
  assistantConfigurationUi,
  defineAgenstraContributorUi,
  slashCommandsUi,
  toolCallUi,
} from '@forepath/agenstra/frontend/util-contributor-host';

import { OPENCODE_SETTING_CATEGORY_LABELS, OPENCODE_SETTING_LABELS } from './labels/opencode-settings.labels';
import { OPENCODE_TOOL_CALLS } from './labels/opencode-tools.labels';

const PAGE_ID = 'agent-config';

/** OpenCode as the assistant of environments: its configuration, its commands and its tools in the chat. */
export default defineAgenstraContributorUi({
  key: 'opencode',
  displayName: () => 'OpenCode',
  state: () => import('./constants/opencode-state.constants').then(({ OPENCODE_STATE }) => OPENCODE_STATE),
  routes: [
    {
      id: PAGE_ID,
      formerIds: ['opencode-config'],
      area: 'admin',
      title: () => $localize`:@@opencode-agentConfigTitle:Agent configuration :: Agenstra`,
      navigation: {
        group: 'agents',
        icon: 'cpu',
        label: () => $localize`:@@opencode-agentConfig:Agent config`,
        title: () => $localize`:@@opencode-navigationTitle:Agent configuration`,
      },
      load: () =>
        import('./pages/configuration-page/configuration-page.component').then(({ ConfigurationPageComponent }) => [
          { path: '', component: ConfigurationPageComponent },
        ]),
    },
  ],
  labels: { settings: OPENCODE_SETTING_LABELS, settingCategories: OPENCODE_SETTING_CATEGORY_LABELS },
  contributes: [
    assistantConfigurationUi({
      pageId: PAGE_ID,
      appliedEvent: 'opencodeConfigSynced',
      loadDialog: () =>
        import('./components/configuration-dialog/configuration-dialog.component').then(
          ({ ConfigurationDialogComponent }) => ConfigurationDialogComponent,
        ),
    }),
    slashCommandsUi({
      load: () =>
        import('./state/slash-commands/slash-commands.facade').then(({ SlashCommandsFacade }) => SlashCommandsFacade),
    }),
    toolCallUi(OPENCODE_TOOL_CALLS),
  ],
});
