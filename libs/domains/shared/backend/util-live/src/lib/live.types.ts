import type { Type } from '@nestjs/common';
import type { ObjectLiteral } from 'typeorm';

export type LiveAction = 'created' | 'updated' | 'deleted';

/** What the console learns: no contents, only where something has changed. It then asks the API as usual. */
export interface LiveNotice {
  readonly area: string;
  /** Left out if many entries have changed at once. */
  readonly id?: string;
  readonly action: LiveAction;
}

export interface LiveChange {
  readonly id?: string;
  readonly action: LiveAction;
  /** Who could read an entry that is deleted now. Afterwards nobody can look it up. */
  readonly userIds?: readonly string[];
}

/** A signed-in person in one scope (tenant, or the whole installation in Agenstra). */
export interface LiveViewer {
  readonly userId: string;
  readonly scopeKey: string;
  /** Administrators and managers, or another role that may read whole areas. */
  readonly roles: readonly string[];
  /** With an access token, administrators only read whole areas where the API allows it for their token too. */
  readonly usesToken: boolean;
  /** Access tokens only see areas whose scope they have. Always true for a browser session. */
  readonly hasScope: (scope: string) => boolean;
}

/** The read rule of an area, the same as for its API. */
export interface LiveAccess {
  /** May read every entry of the area. */
  canReadAll(viewer: LiveViewer): boolean | Promise<boolean>;
  /** Which users may read these entries, apart from those who may read all. */
  readersOf(ids: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>>;
}

export interface LiveEntity<T extends ObjectLiteral = ObjectLiteral> {
  readonly entity: Type<T>;
  /** Column with the id of the entry that the console shows, for example `invoiceId` of an invoice line. */
  readonly idColumn?: Extract<keyof T, string>;
  /** A change of only these columns is not worth a notice, for example the time of the last check. */
  readonly quietColumns?: readonly Extract<keyof T, string>[];
}

export interface LiveOptions {
  readonly access: Type<LiveAccess>;
  /** The scope that also protects the read routes of the area. */
  readonly scope: string;
  /** Tables whose changes send a notice by themselves. */
  readonly entities?: readonly LiveEntity[];
}

export interface LiveDefinition extends LiveOptions {
  readonly area: string;
}

export interface LiveWatch {
  readonly area: string;
  /** Only this entry. Without it the whole area. */
  readonly id?: string;
}

export type LiveBusMessage =
  | { kind: 'changes'; scopeKey: string; changes: (LiveNotice & { userIds?: readonly string[] })[] }
  | { kind: 'recheck'; scopeKey: string; userId: string };

export interface LiveHandshake {
  readonly headers?: Record<string, unknown>;
  readonly auth?: Record<string, unknown>;
}

export interface LiveConnectionScope {
  readonly scopeKey: string;
  readonly tenantId?: string;
}

export interface LiveModuleOptions {
  /** Separates the messages of several applications on the same key-value store. */
  readonly applicationId: string;
  /** Scope and tenant of a new connection. `null` refuses it. */
  readonly scopeOfConnection: (handshake: LiveHandshake) => LiveConnectionScope | null;
  /** The scope of the current request or job. Without one, nobody could be told about the change. */
  readonly currentScope: () => string | undefined;
  /** Runs the read rules in the scope of a notice. */
  readonly runInScope: <T>(scopeKey: string, task: () => Promise<T>) => Promise<T>;
}
