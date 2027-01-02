/** The logger of the caller, so that lines appear under its name. */
export interface CallLogger {
  debug(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface AgentManagerAnswer<T = unknown> {
  readonly status: number;
  readonly data: T;
  readonly headers: object;
}

/** A call without an answer, or with one from 500. */
export interface AgentManagerFailure {
  readonly message: string;
  readonly code?: string;
  /** Set when the call was sent. */
  readonly request?: unknown;
  readonly response?: AgentManagerAnswer;
}

/** A workspace whose address was checked, with the sign-in for its agent manager. */
export interface AgentManagerConnection {
  readonly client: { readonly id: string; readonly endpoint: string };
  /** `null` for addresses that are open to everybody. */
  readonly authorization: string | null;
  readonly rejectUnauthorized: boolean;
}

export interface AgentManagerCall {
  readonly method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** What follows `/api` in the address, for example `/agents/123/chats`. */
  readonly path: string;
  readonly params?: object;
  readonly data?: unknown;
  readonly headers?: Record<string, string>;
  readonly responseType?: 'arraybuffer' | 'json' | 'text';
  /** Type of the body. JSON unless it says something else. */
  readonly contentType?: string;
  /** In milliseconds. Without any limit the call may take as long as the agent manager needs. */
  readonly timeout?: number;
  /** Like `timeout`, but operators can change it with `REQUEST_TIMEOUT`. `timeout` wins over it. */
  readonly defaultTimeout?: number;
  /** Hands over every answer. Otherwise those from 500 are failures. */
  readonly anyStatus?: boolean;
}

/** A call below the address of the caller's topic, for example `/count` below `/agents/123/chats`. */
export interface RelativeAgentManagerCall extends Omit<AgentManagerCall, 'path'> {
  readonly url?: string;
}

/** In what the callers differ. Without any option, a call fails in the way that most of them share. */
export interface AgentManagerResponseOptions {
  /** Log lines appear under the name of the caller. */
  readonly logger: CallLogger;
  /** Writes a debug line for each call, for example "Proxying chat session request to …". */
  readonly announce?: { readonly subject: string; readonly agentId?: string };
  /** Begins the error line when the agent manager refuses a call. `null` writes none. Default: "Request". */
  readonly refusalSubject?: string | null;
  /** Answers from 400 that the caller wants to see like a success. */
  readonly acceptedStatuses?: readonly number[];
  /** Passes 409 on as a conflict, because the user can solve it. Otherwise it is a bad request. */
  readonly passConflict?: boolean;
  /** Passes the messages of other statuses on as they are, without "Request failed: " in front. */
  readonly plainMessages?: boolean;
  /** Fields for programs in the answer to a 400. `null` passes only the message on. */
  readonly describeBadRequest?: (data: unknown, message: string) => object | null;
  /** Reads the message out of an answer that is not always JSON. */
  readonly readMessage?: (response: Pick<AgentManagerAnswer, 'data' | 'headers'>) => string;
  /** Tells the user that a call took longer than ten minutes and may still be running. */
  readonly explainTimeout?: boolean;
}

export interface AgentManagerRequestOptions<T> extends AgentManagerResponseOptions {
  /** The result is `null` when the agent manager does not know the address. */
  readonly missingAsNull?: boolean;
  /** Replaces the error for calls that got no answer, or one from 500. What it returns is the result. */
  readonly onFailure?: (error: AgentManagerFailure, url: string) => T;
}

/** A request of a contributor. Paths and bodies belong to its part in the agent manager. */
export interface EnvironmentRequest {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path below `/api/agents/<id>/`, already encoded. */
  readonly path: string;
  readonly data?: unknown;
  /** Names the request in the log and in errors: `Acme config proxy`. */
  readonly label: string;
}
