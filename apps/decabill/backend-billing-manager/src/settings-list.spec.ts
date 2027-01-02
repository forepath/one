import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  BILLING_SETTINGS,
  BILLING_SETTINGS_CATEGORIES,
  BILLING_SETTINGS_ORDER,
} from '@forepath/decabill/backend/feature-billing-manager';
import { sortSettings } from '@forepath/settings';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { createRegistrations } from './registrations';

const SETTINGS_LIST = join(__dirname, '../settings-list.txt');

describe('settings of the settings page', () => {
  const definitions: SettingDefinition[] = sortSettings(
    [...BILLING_SETTINGS, ...createRegistrations().settings],
    BILLING_SETTINGS_ORDER,
  );
  const categories = [
    ...BILLING_SETTINGS_CATEGORIES,
    ...new Set(definitions.map(({ category }) => category).filter((category) => category.startsWith('addons_'))),
  ];

  // Customers have stored values under these names, and the page shows them in this order
  it('are the ones in settings-list.txt', () => {
    const lines = categories.flatMap((category) => [
      category,
      ...definitions
        .filter((definition) => definition.category === category)
        .map(
          ({ key, type, scope, restartRequired }) => `  ${key} ${type} ${scope}${restartRequired ? ' restart' : ''}`,
        ),
    ]);

    if (process.env.UPDATE_SETTINGS_LIST === 'true' && !process.env.CI) {
      writeFileSync(SETTINGS_LIST, `${lines.join('\n')}\n`);
    }

    expect(lines).toEqual(existsSync(SETTINGS_LIST) ? readFileSync(SETTINGS_LIST, 'utf8').trimEnd().split('\n') : []);
    expect(lines.filter((line) => line.startsWith('  '))).toHaveLength(definitions.length);
  });
});
