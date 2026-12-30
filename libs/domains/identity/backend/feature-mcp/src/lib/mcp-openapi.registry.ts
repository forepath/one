const documents = new Map<string, unknown>();

/**
 * Describe the routes of an external plugin for the MCP server with an OpenAPI document (object, paths without the
 * global prefix). Optional: without one, operations are described from the plugin's controllers and DTO classes.
 * Call it before the application is created.
 */
export function registerMcpOpenApiDocument(key: string, document: unknown): void {
  documents.set(key, document);
}

export function getRegisteredMcpOpenApiDocuments(): unknown[] {
  return [...documents.values()];
}
