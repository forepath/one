import {
  type ConsoleAuthenticationMethod,
  type ProvisionedOidcConfig,
  type ProvisionedSamlConfig,
} from '@forepath/decabill/backend/util-contributor-host';

export interface DecabillBillingProvisioningConfig {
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
  frontend: {
    host: string;
    port: number;
    nodeEnv: string;
    defaultLocale: string;
    cspEnforce?: string;
  };
  backend: {
    host: string;
    port: number;
    websocketNamespace: string;
    nodeEnv: string;
    defaultLocale: string;
    provisioning?: {
      hetznerApiToken?: string;
      digitaloceanApiToken?: string;
    };
    database?: {
      host: string;
      port: number;
      username: string;
      password: string;
      database: string;
    };
    authentication: {
      authenticationMethod: ConsoleAuthenticationMethod;
      staticApiKey?: string;
      oidc?: ProvisionedOidcConfig;
      saml?: ProvisionedSamlConfig;
      disableSignup: boolean;
      disableForceLogin2fa?: boolean;
    };
    encryption: {
      jwtSecret: string;
      encryptionKey: string;
      /** Global HMAC secret for billing_stored_files signatures. */
      fileSigningSecret: string;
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
    rateLimit: {
      enabled: boolean;
      ttl: number;
      limit: number;
    };
    billingFrontendUrl: string;
  };
}
