/**
 * Built-in OpenCode LLM provider metadata (from models.dev / API catalog).
 *
 * @see https://models.dev/
 * @see https://opencode.ai/docs/providers/
 */
export interface OpencodeBuiltinProviderModel {
  /** Model id used in OpenCode (`provider/model` pairs use this id). */
  id: string;
  /** Human-readable display name from models.dev. */
  name: string;
  /**
   * Release status from models.dev (`alpha`, `beta`, `deprecated`). Absent means active.
   * OpenCode never offers `deprecated` models and offers `alpha` ones only with experimental models enabled.
   */
  status?: OpencodeBuiltinModelStatus;
}

/** models.dev model release status. */
export type OpencodeBuiltinModelStatus = 'alpha' | 'beta' | 'deprecated';

/** Why OpenCode will not offer a model listed in an allowlist. */
export type OpencodeUnavailableModelReason = 'deprecated' | 'alpha';

/** A `provider/model` reference OpenCode will not offer although it is configured. */
export interface OpencodeUnavailableModelRef {
  /** `providerId/modelId` as configured. */
  ref: string;
  reason: OpencodeUnavailableModelReason;
}

export interface OpencodeBuiltinProvider {
  /** Provider id used in OpenCode config (`providers.<id>`). */
  id: string;
  /** Human-readable display name. */
  name: string;
  /** Credential environment variable names recommended by models.dev. */
  env: string[];
  /** Models available for this provider from models.dev (empty for unknown / custom). */
  models: OpencodeBuiltinProviderModel[];
  /** Optional npm package for the provider SDK. */
  npm?: string;
  /** Optional API base URL hint from models.dev. */
  api?: string;
}
