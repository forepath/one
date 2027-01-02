import {
  type ConsoleAuthenticationMethod,
  type ProvisionedOidcConfig,
  type ProvisionedSamlConfig,
} from '@forepath/decabill/backend/util-contributor-host';

export interface AgentControllerProvisioningConfig {
  ssh: {
    publicKey: string;
  };
  host: {
    hostname: string;
    /** Fully qualified domain name (e.g. awesome-armadillo-abc12.spirde.com) for SSL and CORS */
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
    };
    /**
     * Public MCP OAuth callback origin (non-privileged port) + HMAC secret.
     * Written as `MCP_OAUTH_PUBLIC_BASE_URL` / `MCP_OAUTH_CALLBACK_SECRET`.
     */
    mcpOAuth?: {
      publicBaseUrl: string;
      callbackSecret: string;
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
    /**
     * Client workspace (agent-manager) URL SSRF / TLS policy for the backend API.
     * Billing-provisioned stacks default to strict TLS, HTTPS-only outbound, DNS validation on,
     * and **`CLIENT_ENDPOINT_ALLOWED_HOSTS=*`** so tenants may use arbitrary agent-manager hostnames.
     * Optional **`clientEndpointAllowedHosts`** / **`security.clientEndpointAllowedHosts`** merge the instance FQDN
     * with listed hosts (or `*` only) for stricter allowlists.
     */
    clientEndpoint?: {
      allowedHosts?: string;
      allowInsecureHttp?: boolean;
      tlsRejectUnauthorized?: boolean;
    };
  };
}
