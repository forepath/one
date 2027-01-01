import type { McpSocketDefinition } from './catalog/mcp-catalog.types';

/** What a product contributes to the shared MCP server. */
export interface McpModuleOptions {
  /** Server name reported to clients, e.g. `decabill`. */
  serverName: string;
  /** Product name used in texts, e.g. `Decabill`. */
  productName: string;
  /** One or two sentences: what the product is and which terms matter. */
  productDescription: string;
  /** Typical workflows as numbered steps; shown by the `guide` tool. */
  workflows: readonly string[];
  /** Whether the endpoint takes the tenant as path segment (`/api/mcp/{tenant}`). */
  tenantPath: boolean;
  /** Raw text (YAML or JSON) of the product's OpenAPI document. */
  loadOpenApi: () => string;
  /** Raw text (YAML or JSON) of the product's AsyncAPI document. */
  loadAsyncApi: () => string;
  sockets: readonly McpSocketDefinition[];
}

/** The authenticated personal access token session behind an MCP request. */
export interface McpPrincipal {
  userId: string;
  role: string;
  tokenId: string;
  scopes: string[];
  /** Session JWT of the token (exchanged by `PatBearerExchangeMiddleware`), used for the API calls. */
  sessionToken: string;
  tenantId: string;
  clientAddress: string;
  language?: string;
  /** Areas administrators switched off for MCP; passed on to routes that return records of several areas. */
  blockedAreas?: readonly string[];
}
