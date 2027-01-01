<!-- nav: MCP Server -->

# MCP server

Decabill has a built-in remote [Model Context Protocol](https://modelcontextprotocol.io) server. AI clients such as Claude Code, Cursor, Visual Studio Code or OpenCode connect to it and can then work with everything the REST API offers, with the rights of one personal access token.

It is part of the API: there is nothing to install or to run next to it. The server is on by default. Nobody can use it until they create a token with the scope `mcp:write`.

## Connect an AI client

1. Open **Access Tokens** (`/settings/tokens`) in the billing console and create a token with the scope **AI access (MCP)** (`mcp:write`) and only the other scopes the client really needs. "Select all" leaves the MCP scope out on purpose.
2. Choose **Connect an AI client** in the header of the same page. It shows the server address and a ready-made configuration for each client.
3. Replace the example token with yours.

Claude Code:

```bash
claude mcp add --transport http decabill https://billing.example.com/api/mcp/default \
  --header "Authorization: Bearer fp_pat_YOUR_TOKEN"
```

Cursor (`~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "decabill": {
      "url": "https://billing.example.com/api/mcp/default",
      "headers": { "Authorization": "Bearer fp_pat_YOUR_TOKEN" }
    }
  }
}
```

Any other client works too if it supports streamable HTTP and a custom `Authorization` header.

The tenant is part of the address (`/api/mcp/{tenant}`), because MCP clients cannot be expected to send the `X-Tenant` header. `/api/mcp` uses the default tenant, or the tenant of the header when a client sends one. A token only works for the tenant it was created in.

## Tools

The API has far too many operations for one tool each. A short list of tools finds and runs all of them:

| Tool                   | Purpose                                                               |
| ---------------------- | --------------------------------------------------------------------- |
| `guide`                | How to work with Decabill: areas, typical workflows, rules and limits |
| `search_operations`    | Finds operations by words, area or access type                        |
| `describe_operation`   | Parameters, body, response and required scopes of an operation        |
| `run_read_operation`   | Runs an operation that only reads                                     |
| `run_write_operation`  | Runs an operation that creates or changes something                   |
| `run_delete_operation` | Runs an operation that deletes something or cannot be undone          |
| `wait_for_events`      | Waits for live events (websocket) for up to two minutes               |

```mermaid
sequenceDiagram
    participant C as AI client
    participant M as MCP server
    participant A as API (same process)

    C->>M: search_operations "open invoices"
    M-->>C: matching operations this token may use
    C->>M: run_read_operation listInvoices
    M->>M: scope, access rules, limits
    M->>A: request with the rights of the token
    A-->>M: response
    M-->>C: result, marked as data
```

Clients can ask for confirmation per tool, because reading, changing and deleting are separate tools. Running an operation with the wrong tool is refused. Operations that cannot be undone count as deleting, even when they create something: registering, transferring or renewing a [domain](./domains.md) needs `run_delete_operation`. An operation counts until it has really finished, even if the client disconnects.

The list of operations is built at startup from the registered routes and described by the OpenAPI and AsyncAPI documents, so it always matches the running version. Routes of add-ons and [plugins](./dynamic-provider-plugins.md#contributor-nest-modules-nestmodule) are part of it as soon as they are registered.

Files are returned as encoded content with their name and type; uploads are sent the same way.

## Security

- **Personal access tokens only.** Console sessions, app tokens and `STATIC_API_KEY` are refused. With `AUTHENTICATION_METHOD=api-key` or `mtls` the server is not available, because these modes have no tokens.
- **No extra rights.** Every operation runs through the same guards as a normal API request: scopes, role, tenant, account locks and rate limits. Revoking a token, removing a scope or demoting the user takes effect immediately.
- **A separate scope.** `mcp:write` only opens the MCP server. Existing tokens do not get it, "select all" does not add it, and apps cannot request it.
- **Interactive-only functions stay interactive.** Managing tokens, apps and the MCP settings is not possible through the MCP server.
- **Results are data.** Texts from customers, tickets or files are marked as data, so that the AI client does not treat them as instructions. This lowers the risk of prompt injection but cannot rule it out: give a client only the scopes it needs, and keep the confirmation for changes switched on.

## Administration

Administrators (not managers) find the page **MCP server** (`/mcp`) in the administration of the console. Changes apply immediately.

- **Overview:** state, server address, required scope and the setup for each client. The power button switches the server on or off.
- **Access:** all operations with their state. **Access rules** allows or blocks reading, writing and deleting and whole areas; the row menu and the bulk actions block single operations. These rules only narrow what a token may do, never widen it.
- **Activity:** who ran which operation with which token, the result and the duration. Parameters and contents are never stored. Entries are removed after 30 days.

The same functions exist in the API (`/mcp-settings`, interactive administrator sessions only). Every change sends the webhook event `mcp.settings_updated`.

`MCP_ENABLED=false` switches the server off for the whole installation; the console then shows that the operator did this.

## Limits

| Limit                                | Value                              |
| ------------------------------------ | ---------------------------------- |
| Requests per user                    | 240 per minute                     |
| Operations at the same time per user | 5                                  |
| Size of a request (with uploads)     | 10 MB                              |
| Size of a response or file           | 5 MB                               |
| Text of one result                   | 200,000 characters                 |
| Waiting for events                   | up to 120 seconds, up to 50 events |

The rate limits of the API apply on top. Limits per user cover all tokens of that user. Each request carries one message; batches are refused.

## Troubleshooting

| Answer                        | Meaning                                                                                                                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`                         | Unknown tenant, a different tenant in the header `X-Tenant`, or an invalid request                                                                                         |
| `401`                         | The token is missing, wrong, expired or revoked                                                                                                                            |
| `403`                         | Not a personal access token itself (session tokens from `/auth/token` are refused too), the token lacks the scope `mcp:write`, or an administrator switched the server off |
| `404`                         | Wrong address, or the server is not available in this installation                                                                                                         |
| `413`                         | The request is larger than 10 MB                                                                                                                                           |
| `429`                         | Too many requests; try again after the time in `Retry-After`                                                                                                               |
| "Not allowed" on an operation | A scope is missing or an administrator blocked it; the message says which                                                                                                  |

## Related documentation

- **[Authentication](./authentication.md#personal-access-tokens-users-oidc-and-saml-modes)** Personal access tokens and scopes
- **[Webhooks](./webhooks.md)** Event `mcp.settings_updated`
- **[Dynamic provider plugins](./dynamic-provider-plugins.md)** Describing the routes of a plugin
