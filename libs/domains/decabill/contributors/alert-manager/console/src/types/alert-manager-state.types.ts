import type {
  AlertChannel,
  AlertChannelInput,
  AlertDataset,
  AlertIncident,
  AlertIncidentQuery,
  AlertPreset,
  AlertPresetInput,
  AlertRuleInput,
  AlertServiceOverview,
  AlertServiceRef,
  AlertServiceRow,
} from './alert-manager.types';

interface AlertListItems {
  channels: AlertChannel;
  presets: AlertPreset;
  services: AlertServiceRow;
  datasets: AlertDataset;
  incidents: AlertIncident;
}

export type AlertListKind = keyof AlertListItems;

export interface AlertList<T> {
  items: readonly T[];
  /** More than the items when the server sends pages. */
  total: number;
  isLoading: boolean;
  error: string | null;
}

export type AlertLists = { [Kind in AlertListKind]: AlertList<AlertListItems[Kind]> };

/** What to load. `userId`: staff look at one customer. */
export type AlertListRequest =
  | { kind: 'channels' | 'presets' | 'services'; adminMode: boolean; userId?: string | null }
  | { kind: 'datasets'; adminMode: boolean; service: AlertServiceRef }
  | { kind: 'incidents'; adminMode: boolean; query: AlertIncidentQuery };

export type AlertMutation =
  | { type: 'saveRule'; service: AlertServiceRef; ruleId: string | null; rule: AlertRuleInput }
  | { type: 'deleteRule'; service: AlertServiceRef; ruleId: string }
  | { type: 'setRuleEnabled'; service: AlertServiceRef; ruleId: string; enabled: boolean }
  | { type: 'muteRule'; service: AlertServiceRef; ruleId: string; minutes: number | null }
  | { type: 'createChannel'; channel: AlertChannelInput }
  | { type: 'updateChannel'; channelId: string; channel: AlertChannelInput }
  | { type: 'deleteChannel' | 'setDefaultChannel' | 'requestCode' | 'rotateSecret' | 'testChannel'; channelId: string }
  | { type: 'confirmChannel'; channelId: string; code: string }
  | { type: 'savePreset'; presetId: string | null; preset: AlertPresetInput }
  | { type: 'deletePreset'; presetId: string; keepRules: boolean }
  | { type: 'assignPreset'; presetId: string; itemIds: string[] }
  | { type: 'applyPresetUpdate'; presetId: string; itemId: string }
  | { type: 'detachPreset'; presetId: string; itemId: string; keepRules: boolean }
  | {
      type: 'changePresetServices';
      presetId: string;
      added: readonly string[];
      removed: readonly string[];
      keepRules: boolean;
    };

/** End of a change. It stays in the state only until the view that asked for it has read it. */
export interface AlertMutationOutcome {
  requestId: number;
  error: string | null;
  /** Answer to changes of a channel, with its signing secret when there is a new one. */
  channel: AlertChannel | null;
}

export interface AlertManagerState {
  /** Service whose tab is open. */
  service: AlertServiceRef | null;
  adminMode: boolean;
  overview: AlertServiceOverview | null;
  isOverviewLoading: boolean;
  overviewError: string | null;
  lists: AlertLists;
  /** Changes that somebody waits for. */
  pending: readonly number[];
  outcome: AlertMutationOutcome | null;
}
