import { POSTAL_ADDRESS_POSITIONS } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { tenantSetting } from '../../utils/setting-definitions.utils';
import { DEFAULT_POSTAL_PROVIDER } from '../postal-letter.constants';

export const LETTERS_SETTINGS: readonly SettingDefinition[] = [
  // Postal delivery (documents sent as physical letters through a postal provider; Pingen is built in)
  tenantSetting('postal', 'BILLING_DEFAULT_POSTAL_PROVIDER', 'string', {
    maxLength: 64,
    defaultValue: DEFAULT_POSTAL_PROVIDER,
  }),
  tenantSetting('postal', 'BILLING_POSTAL_COVER_PAGE', 'boolean', { defaultValue: 'true' }),
  tenantSetting('postal', 'BILLING_POSTAL_ADDRESS_POSITION', 'enum', {
    options: POSTAL_ADDRESS_POSITIONS,
    defaultValue: 'left',
  }),
];
