export interface GlobalConfigPatchResult {
  ok: boolean;
  status: number;
  statusText: string;
  /** Response body of a failed PATCH. */
  bodyText: string;
}

export interface OpencodeSyncEffectiveResult {
  ok: boolean;
  /** Keep controller sync target pending (container missing / not ready). */
  defer?: boolean;
  error?: string;
  /** Whitelisted `provider/model` refs OpenCode does not offer after the sync (absent when all are offered). */
  unavailableModels?: string[];
}
