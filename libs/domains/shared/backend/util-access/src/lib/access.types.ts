/** Permissions per message of a live connection. All of them are needed, `[]` means none beyond connecting. */
export type LiveMessageScopes = Readonly<Record<string, readonly string[]>>;

/**
 * Who may call a route:
 * - `admin`: administrators, and managers where they are allowed
 * - `signedIn`: every signed-in user. The service checks whom the record belongs to
 * - `interactive`: only people in a browser session, no tokens. The service checks as for `signedIn`
 * - `service`: another of our backends, or a server that proves who it is
 * - `public`: everyone
 */
export type AccessKind = 'admin' | 'signedIn' | 'interactive' | 'service' | 'public';

/** For routes that the sign-in guards let pass. */
export interface OpenAccess {
  /** Why nobody has to be signed in. */
  reason: string;
  /** What protects the route instead, such as a signature, a one-time code or a request limit. */
  protectedBy: string;
}

export interface DeclaredAccess extends Partial<OpenAccess> {
  kind: 'signedIn' | 'service' | 'public';
}

/** Access of a live connection. Events that are not listed are refused for access tokens. */
export interface LiveConnectionAccess {
  access: Exclude<AccessKind, 'public'>;
  /** Permissions per message from the client. */
  inbound?: LiveMessageScopes;
  /** Permissions per message to the client. */
  outbound?: LiveMessageScopes;
}

export interface RouteAccess {
  /** Method and path, such as `GET /invoices/:id`. */
  route: string;
  /** Class and method, such as `InvoicesController.get`. */
  handler: string;
  /** `undefined` if the route does not say who it is for. */
  access?: AccessKind;
  roles: string[];
  scopes: string[];
  /** Guards on the route and its controller. */
  guards: string[];
  /** Own request limit. Routes without one have the general limit of the application. */
  limit?: string;
  open?: Partial<OpenAccess>;
}

export interface LiveConnectionInfo {
  /** Path of the connection, such as `socket/billing`. */
  namespace: string;
  gateway: string;
  access?: LiveConnectionAccess['access'];
  inbound: Record<string, readonly string[] | undefined>;
  outbound: Record<string, readonly string[] | undefined>;
}
