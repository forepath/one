/** File passed to an upload operation. */
export interface McpFileInput {
  field?: string;
  filename: string;
  contentType?: string;
  /** Base64. */
  data: string;
}

/** Arguments of the `run_*_operation` tools. */
export interface McpCallInput {
  pathParameters?: Record<string, unknown>;
  query?: Record<string, unknown>;
  headers?: Record<string, unknown>;
  body?: unknown;
  files?: McpFileInput[];
}

export interface McpCallResult {
  /** HTTP status; null for websocket actions. */
  status: number | null;
  ok: boolean;
  data?: unknown;
  file?: { contentType: string; filename?: string; base64: string; size: number };
}

/** The call was refused before it reached the API; the message is meant for the AI client. */
export class McpInputError extends Error {}
