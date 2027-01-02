import { customerRecords, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';

import { ALERT_MODULE_KEY } from '../constants/alert-manager.constants';
import { ALERT_CHANNELS_ENTRY_ID, ALERT_PRESETS_ENTRY_ID } from '../constants/alert-pages.constants';
import { AlertChannelEntity } from '../entities/alert-channel.entity';
import { AlertPresetEntity } from '../entities/alert-preset.entity';

/** Channels and presets of the quick search, with the conditions of their list routes. Never the address of a channel. */
export const ALERT_QUICK_SEARCH: readonly QuickSearchSource[] = [
  ...customerRecords({
    type: `${ALERT_MODULE_KEY}.channel`,
    page: ALERT_CHANNELS_ENTRY_ID,
    scope: 'alerts',
    entity: AlertChannelEntity,
    alias: 'channel',
    select: { id: 'channel.id', title: 'channel.name' },
    columns: ['channel.name'],
    orderBy: 'channel.updated_at',
    // Every customer has the channel of the login address; it has no name of its own.
    refine: (qb) => qb.andWhere("channel.kind <> 'login_email'"),
  }),
  ...customerRecords({
    type: `${ALERT_MODULE_KEY}.preset`,
    page: ALERT_PRESETS_ENTRY_ID,
    scope: 'alerts',
    owner: 'with-shared',
    entity: AlertPresetEntity,
    alias: 'preset',
    select: { id: 'preset.id', title: 'preset.name' },
    columns: ['preset.name'],
    orderBy: 'preset.updated_at',
  }),
];
