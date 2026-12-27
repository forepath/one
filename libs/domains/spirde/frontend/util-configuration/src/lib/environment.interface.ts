import type {
  ApiConfigWithWebsocket,
  BaseEnvironment,
  CommunicationConfig,
  LandingConfig,
} from '@forepath/shared/frontend/util-configuration';

export type SpirdeBillingWebsocket = 'billing' | 'projects';

export interface SpirdeBillingConsoleEnvironment extends BaseEnvironment {
  billing: ApiConfigWithWebsocket<SpirdeBillingWebsocket>;
}

export interface SpirdeLandingEnvironment extends BaseEnvironment {
  landing: LandingConfig;
  communication: CommunicationConfig;
}

/** Default fileReplacement target type (landingpage). */
export type Environment = SpirdeLandingEnvironment;
