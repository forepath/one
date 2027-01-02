import {
  CONTROLLER_SETTINGS,
  ControllerSettingsOverrideEntity,
} from '@forepath/agenstra/backend/feature-agent-controller';
import { toSettingOverride } from '@forepath/settings';
import { confirmationsSetting } from '@forepath/shared/backend/util-contributor-packages';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { preloadSettingsOverrides } from '@forepath/shared/backend/util-settings-overrides';
import { Logger } from '@nestjs/common';

import { PACKAGES_APPLICATION } from './packages/packages.constants';
import { typeormConfig } from './typeorm.config';

/** Console settings overrides apply before the application reads its configuration. */
export async function preloadControllerSettingsOverrides(registrations: RegistrationSet): Promise<void> {
  const logger = new Logger('SettingsOverridesBootstrap');

  await preloadSettingsOverrides({
    dataSourceOptions: typeormConfig,
    entity: ControllerSettingsOverrideEntity,
    definitions: [...CONTROLLER_SETTINGS, ...registrations.settings, confirmationsSetting(PACKAGES_APPLICATION)],
    toRecord: toSettingOverride,
    logger: { log: (message) => logger.log(message), warn: (message) => logger.warn(message) },
  });
}
