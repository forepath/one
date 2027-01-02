import type { OpencodeClient } from './opencode-sdk.types';

/** Address and sign-in of the server in one container. */
export interface OpenCodeConnection {
  baseUrl: string;
  authorization: string;
}

export interface CachedOpencodeClient {
  client: OpencodeClient;
  baseUrl: string;
  password: string;
  containerId: string;
}
