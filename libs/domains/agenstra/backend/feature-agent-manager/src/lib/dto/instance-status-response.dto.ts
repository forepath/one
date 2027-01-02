import type { InstanceDependencyHealth, WaitingLine } from '@forepath/shared/backend';

export class InstanceStatusResponseDto {
  instanceId!: string;
  serviceName!: string;
  role!: string;
  hostname!: string;
  installedVersion!: string;
  startedAt!: string;
  uptimeSeconds!: number;
  dependencies!: InstanceDependencyHealth;
  /** Work that waits in the memory of the manager, such as chats. */
  waitingLines!: WaitingLine[];
}
