import type { QueueServiceGroup } from '@forepath/queues-api';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import type { ModuleMetadata, Type } from '@nestjs/common';
import type { Request } from 'express';

/** What an administrator has started by hand. */
export interface QueueAction {
  kind: 'retry' | 'run-schedule';
  queue: string;
  jobName: string;
  jobId: string;
}

export interface QueuesAccess {
  /** Beyond the role and scope, which the sign-in guards check. */
  isAllowed(request: Request): boolean;
  /** The same rule for the live connection. */
  canWatch(viewer: LiveViewer): boolean;
  /** Everyone whose console has to learn about a change, such as the tenants that may see all queues. */
  liveScopes(): readonly string[];
  /** Name of the signed-in administrator, for the record. */
  nameOf(request: Request): Promise<string>;
  /** Keeps the action in the log of the product, if it has one. */
  record?(action: QueueAction, request: Request): Promise<void>;
}

export interface QueueServiceGroups {
  list(): Promise<QueueServiceGroup[]>;
}

export interface QueuesAreaOptions {
  controllerPath: string;
  /** Who may call the routes, as on every other controller of the product. */
  decorators: readonly ClassDecorator[];
  access: Type<QueuesAccess>;
  groups?: Type<QueueServiceGroups>;
  /** Modules with what `access` and `groups` inject, and with the state of the services. */
  imports: NonNullable<ModuleMetadata['imports']>;
}
