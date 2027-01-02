import { BillingSettingsOverrideEntity } from '@decabill/platform';
import { BILLING_SETTINGS } from '@forepath/decabill/backend';
import { toSettingOverride } from '@forepath/settings';
import { confirmationsSetting } from '@forepath/shared/backend/util-contributor-packages';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { preloadSettingsOverrides } from '@forepath/shared/backend/util-settings-overrides';
import { Logger } from '@nestjs/common';

import { PACKAGES_APPLICATION } from './packages/packages.constants';
import { typeormConfig } from './typeorm.config';

/** Console settings overrides apply before the application reads its configuration. */
export async function preloadBillingSettingsOverrides(registrations: RegistrationSet): Promise<void> {
  const logger = new Logger('SettingsOverridesBootstrap');

  await preloadSettingsOverrides({
    dataSourceOptions: typeormConfig,
    entity: BillingSettingsOverrideEntity,
    definitions: [...BILLING_SETTINGS, ...registrations.settings, confirmationsSetting(PACKAGES_APPLICATION)],
    toRecord: toSettingOverride,
    logger: { log: (message) => logger.log(message), warn: (message) => logger.warn(message) },
  });
}
