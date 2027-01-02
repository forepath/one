import { defineUiContributionType } from '@forepath/shared/frontend/util-contributor-ui';

import type { AssistantConfigurationUi } from '../types/assistant-configuration.types';
import type { SlashCommandsUi } from '../types/slash-commands.types';
import type { ToolCallUi } from '../types/tool-call.types';

/** The configuration of an assistant for a workspace or an environment. */
export const assistantConfigurationUi = defineUiContributionType<AssistantConfigurationUi>(
  'agenstra.assistant-configuration',
);
/** Commands of an assistant that the chat suggests. */
export const slashCommandsUi = defineUiContributionType<SlashCommandsUi>('agenstra.slash-commands');
/** How the chat shows the tools of an assistant. */
export const toolCallUi = defineUiContributionType<ToolCallUi>('agenstra.tool-calls');
