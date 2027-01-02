import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';

import type { CONTAINERS_SETTINGS } from '../constants/containers.settings';

export type ContainersSettings = SettingsOf<typeof CONTAINERS_SETTINGS>;
