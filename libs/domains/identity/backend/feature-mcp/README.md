# identity-backend-feature-mcp

Remote MCP server of the product APIs (Agenstra controller, Decabill billing manager).

- `/api/mcp` (and `/api/mcp/{tenant}` where the product has tenants) speaks MCP over streamable HTTP. Personal access
  tokens with the scope `mcp:write` only.
- A few tools reach every operation: `guide`, `search_operations`, `describe_operation`, `run_read_operation`,
  `run_write_operation`, `run_delete_operation` and `wait_for_events`.
- Operations come from the registered controller routes (scopes and roles from the code), described by the OpenAPI and
  AsyncAPI documents. New endpoints and add-on routes appear without extra work.
- Operations run through the API of the same process over an in-memory connection, so every guard, pipe, filter and
  rate limit applies as for any other request.
- `/api/mcp-settings` lets administrators switch the server off, narrow the access and read the activity.

Access types: `GET` = read, `DELETE` = delete, everything else = write. Override with `x-mcp-access: read | delete | none` in
the OpenAPI document (previews are reads, irreversible actions such as voiding an invoice are deletes, `none` leaves a route out). `x-mcp-delete-when: [force]` turns a call into a delete when its body sets one of the listed options; `volumes.startEmpty` means the option in any entry of a list or object.

Limits count per user, not per token, so that more tokens do not buy more capacity.

Products register `McpModule.register({...})` and call `createMcpBodyMiddleware()` before their body parsers.
