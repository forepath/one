import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';

import type { AGENTS_SETTINGS } from '../constants/agents.settings';

export type AgentsSettings = SettingsOf<typeof AGENTS_SETTINGS>;
