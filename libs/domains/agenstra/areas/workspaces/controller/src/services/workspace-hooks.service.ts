import {
  WORKSPACE_DETAILS,
  WORKSPACE_LISTENERS,
  WORKSPACE_REMOVERS,
  type WorkspaceDetails,
  type WorkspaceListener,
  type WorkspaceRecord,
} from '@agenstra/workspaces-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { Injectable, Logger } from '@nestjs/common';

/** Other areas that belong to the life of a workspace. They register themselves, this area knows none of them. */
@Injectable()
export class WorkspaceHooksService {
  private readonly logger = new Logger(WorkspaceHooksService.name);

  constructor(private readonly registrations: Registrations) {}

  async describeWorkspace(workspaceId: string): Promise<WorkspaceDetails> {
    const details = await Promise.all(
      this.registrations.contributions(WORKSPACE_DETAILS).map(({ value }) => value.describeWorkspace(workspaceId)),
    );

    return Object.assign({}, ...details);
  }

  announceCreated(workspace: WorkspaceRecord, userId?: string): void {
    this.tellListeners((listener) => listener.onCreated?.(workspace, userId));
  }

  announceUpdated(workspace: WorkspaceRecord, userId?: string): void {
    this.tellListeners((listener) => listener.onUpdated?.(workspace, userId));
  }

  announceRemoved(workspace: WorkspaceRecord, userId?: string): void {
    this.tellListeners((listener) => listener.onRemoved?.(workspace, userId));
  }

  /** True when somebody was responsible for the workspace and has removed it. Errors stop the removal. */
  async removeByOwner(workspaceId: string): Promise<boolean> {
    for (const { value } of this.registrations.contributions(WORKSPACE_REMOVERS)) {
      if (await value.removeWorkspace(workspaceId)) return true;
    }

    return false;
  }

  /** All of them start at once, in the order of the registrations. Nobody waits for the end. */
  private tellListeners(tell: (listener: WorkspaceListener) => void | Promise<void>): void {
    for (const { registration, value } of this.registrations.contributions(WORKSPACE_LISTENERS)) {
      const run = async (): Promise<void> => await tell(value);

      run().catch((error: Error) =>
        this.logger.debug(`"${registration.key}" failed after the change of a workspace: ${error.message}`),
      );
    }
  }
}
