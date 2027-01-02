import type { ProfileKind } from '@decabill/profiles-api';
import type { Observable } from 'rxjs';

import type { CustomDataEntry } from './profile-requests.types';

export type { ProfileKind };

/** Values that only staff sees, by key. */
export type CustomData = Record<string, string>;

export interface CustomDataRow {
  key: string;
  value: string;
  /** The key of a stored entry cannot be changed. */
  existingKey: boolean;
}

export interface CustomDataTexts {
  title: string;
  owner: string;
  ownerIntro: string;
  entries: string;
  entry: string;
  key: string;
  value: string;
  add: string;
  empty: string;
  save: string;
}

/** The custom data as it was loaded. */
export interface StoredCustomData {
  customData: CustomData;
  customDataVersion: string;
}

export interface CustomDataChange {
  stored: StoredCustomData;
  next: CustomData;
}

/** The requests for custom data, the same for every kind of profile. */
export interface CustomDataApi<Detail extends StoredCustomData> {
  getById(id: string): Observable<Detail>;
  addCustomData(id: string, entry: CustomDataEntry, version: string): Observable<Detail>;
  updateCustomData(id: string, key: string, entry: Pick<CustomDataEntry, 'value'>, version: string): Observable<Detail>;
  deleteCustomData(id: string, key: string, version: string): Observable<Detail>;
}
