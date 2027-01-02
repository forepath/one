import {
  type ManagerAuthenticationMethod,
  type ProvisionedOidcConfig,
} from '@forepath/decabill/backend/util-contributor-host';

export interface AgentManagerProvisioningConfig {
  ssh: {
    publicKey: string;
  };
  host: {
    hostname: string;
    /** Fully qualified domain name for SSL and CORS */
    fqdn: string;
  };
  proxy: {
    httpPort: number;
    httpsPort: number;
  };
  backend: {
    host: string;
    port: number;
    websocketNamespace?: string;
    nodeEnv: string;
    database?: {
      host: string;
      port: number;
      username: string;
      password: string;
      database: string;
    };
    /** Manager supports only api-key or oidc (headless API: no users / saml sign-in). */
    authentication: {
      authenticationMethod: ManagerAuthenticationMethod;
      staticApiKey?: string;
      oidc?: ProvisionedOidcConfig;
    };
    encryption: {
      encryptionKey: string;
      /** JWT signing secret for local auth features (same generation as agent-controller provisioning). */
      jwtSecret: string;
      /**
       * HMAC secret for per-agent context MCP tokens (`AGENT_CONTEXT_TOKEN_SECRET`).
       * When omitted the manager falls back to `ENCRYPTION_KEY`.
       */
      contextTokenSecret?: string;
    };
    smtp: {
      host: string;
      port: number;
      user: string;
      password: string;
      from: string;
    };
    cors: {
      origin: string;
    };
    /** Git configuration for agent-manager (optional). Passed as GIT_* env vars. */
    git?: {
      setupMode?: 'clone' | 'empty';
      repositoryUrl?: string;
      username?: string;
      token?: string;
      password?: string;
      privateKey?: string;
      commitAuthorName?: string;
      commitAuthorEmail?: string;
    };
  };
}
