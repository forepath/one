import type { InheritedAdditiveEntry, JsonObject } from '@forepath/agenstra/shared/util-opencode-config';

/** Columns that the rows of all layers have. */
export interface StoredOpencodeLayer {
  config?: Record<string, unknown> | null;
  overrides?: Record<string, unknown> | null;
  locks?: string[] | null;
  /** JSON, encrypted in the database. */
  secrets?: string | null;
  updatedAt?: Date;
}

/** What is known about the layers around a change, to enforce the lists of allowed and denied entries. */
export interface AllowDenySanitizeOptions {
  parentOverlaysLowToHigh: JsonObject[];
  inheritedAdditive: InheritedAdditiveEntry[];
  existingConfig?: Record<string, unknown> | null;
  existingOverrides?: Record<string, unknown> | null;
}
