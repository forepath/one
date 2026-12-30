import type { IdentityAuthEnvironment } from '@forepath/identity/frontend';

/** How to add the MCP server to one AI client. */
export interface McpClientSetup {
  id: string;
  /** Product name of the client (never translated); `null` for "other clients". */
  name: string | null;
  /** File the snippet belongs into; `null` when it is a command or plain connection data. */
  file: string | null;
  snippet: string;
}

export const MCP_TOKEN_PLACEHOLDER = 'fp_pat_YOUR_TOKEN';

/** Address of the MCP server for the API this console uses, tenant included where the product has tenants. */
export function mcpServerUrl(environment: Pick<IdentityAuthEnvironment, 'apiUrl' | 'tenantId'>): string {
  const base = new URL(environment.apiUrl, globalThis.location?.origin).toString().replace(/\/+$/, '');

  return `${base}/mcp${environment.tenantId ? `/${encodeURIComponent(environment.tenantId)}` : ''}`;
}

/** Name of the server in client configurations: the product name in lower case, e.g. `decabill`. */
export function mcpServerName(productName: string): string {
  return (
    productName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'server'
  );
}

export function mcpClientSetups(url: string, name: string): McpClientSetup[] {
  const authorization = `Bearer ${MCP_TOKEN_PLACEHOLDER}`;
  const headers = { Authorization: authorization };
  const json = (value: unknown) => JSON.stringify(value, null, 2);

  return [
    {
      id: 'claude-code',
      name: 'Claude Code',
      file: null,
      snippet: `claude mcp add --transport http ${name} ${url} --header "Authorization: ${authorization}"`,
    },
    {
      id: 'cursor',
      name: 'Cursor',
      file: '~/.cursor/mcp.json',
      snippet: json({ mcpServers: { [name]: { url, headers } } }),
    },
    {
      id: 'vscode',
      name: 'Visual Studio Code',
      file: '.vscode/mcp.json',
      snippet: json({ servers: { [name]: { type: 'http', url, headers } } }),
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      file: 'opencode.json',
      snippet: json({ mcp: { [name]: { type: 'remote', url, headers } } }),
    },
    { id: 'other', name: null, file: null, snippet: `${url}\nAuthorization: ${authorization}` },
  ];
}

/** Copies text; `false` when the browser refuses the clipboard. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    return false;
  }
}
