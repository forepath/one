/// <reference types="jest" />
import { CONTAINER_PROJECT_OWNERS } from '@decabill/container-manager-api';
import {
  ADDON_MODULES,
  AUDIT_LOG,
  EVENTS,
  NODE_EXECUTION,
  type NodeExecOptions,
  type NodeExecutionTarget,
  PLANS,
  SERVICES,
  SUBSCRIPTION_ADDONS,
  SUBSCRIPTIONS,
} from '@forepath/decabill/backend/util-contributor-host';
import { Registrations } from '@forepath/shared/backend/util-contributors';

import { ContainerComposeProjectsRepository } from '../repositories/container-compose-projects.repository';
import { ContainerStatsSamplesRepository } from '../repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from '../repositories/container-stats-summaries.repository';
import { ContainerAccessService } from '../services/hosts/container-access.service';
import { ContainerActionsService } from '../services/hosts/container-actions.service';
import { ContainerDockerService } from '../services/hosts/container-docker.service';
import { ContainerFailuresService } from '../services/hosts/container-failures.service';
import { ContainerHostService } from '../services/hosts/container-host.service';
import { ContainerOwnersService } from '../services/hosts/container-owners.service';
import { ContainerResourcesService } from '../services/hosts/container-resources.service';
import { ContainersService } from '../services/hosts/containers.service';

import { createServices } from './create-services.testing';

/** Commands on servers as the host runs them over SSH, without a node agent. */
export function createNodeExecution(ssh: { exec: jest.Mock; waitUntilReachable: jest.Mock }): {
  usesAgent: jest.Mock;
  canExecute: jest.Mock;
  exec: (target: NodeExecutionTarget, command: string, options: NodeExecOptions) => Promise<unknown>;
} {
  return {
    usesAgent: jest.fn().mockResolvedValue(false),
    canExecute: jest.fn().mockResolvedValue(true),
    exec: async (target: NodeExecutionTarget, command: string, options: NodeExecOptions) => {
      await ssh.waitUntilReachable(options.sshHost, 22, options.waitForSshMs);

      const input = options.input === undefined ? {} : { input: options.input };
      const more = { subscriptionItemId: target.id, timeoutMs: options.timeoutMs, ...input };

      return {
        ...(await ssh.exec(options.sshHost, 22, 'root', target.sshPrivateKey, command, more)),
        transport: 'ssh',
      };
    },
  };
}

/** The services for single servers over a customer, a service and an SSH connection that are not real. */
export class HostServices {
  readonly subscriptions = { findByIdOrThrow: jest.fn() };
  readonly serviceRecords = { findByIdAndSubscriptionId: jest.fn() };
  readonly subscriptionAddons = { findActiveBySubscriptionId: jest.fn() };
  readonly plans = { findByIdOrThrow: jest.fn() };
  readonly ssh = { waitUntilReachable: jest.fn(), exec: jest.fn() };
  readonly addonModules = { has: jest.fn(), get: jest.fn() };
  readonly publisher = { publish: jest.fn() };
  readonly samples = { listLatestPoints: jest.fn() };
  readonly summaries = { findByItemId: jest.fn() };
  readonly auditLog = { log: jest.fn() };
  readonly docker = { isInstalling: jest.fn(), startEnsureDocker: jest.fn() };
  readonly composeProjects = { listOwnedByItem: jest.fn() };
  /** Add-ons that say which projects are theirs. */
  readonly projectOwners: Array<{ registration: { key: string }; value: { ownsProject: jest.Mock } }> = [];
  private readonly registrations = {
    contributions: (point: unknown) => (point === CONTAINER_PROJECT_OWNERS ? this.projectOwners : []),
  };
  private readonly get = createServices([
    [SUBSCRIPTIONS, this.subscriptions],
    [SERVICES, this.serviceRecords],
    [SUBSCRIPTION_ADDONS, this.subscriptionAddons],
    [PLANS, this.plans],
    [NODE_EXECUTION, createNodeExecution(this.ssh)],
    [ADDON_MODULES, this.addonModules],
    [EVENTS, this.publisher],
    [AUDIT_LOG, this.auditLog],
    [Registrations, this.registrations],
    [ContainerStatsSamplesRepository, this.samples],
    [ContainerStatsSummariesRepository, this.summaries],
    [ContainerComposeProjectsRepository, this.composeProjects],
    [ContainerDockerService, this.docker],
  ]);
  readonly access = this.get(ContainerAccessService);
  readonly host = this.get(ContainerHostService);
  readonly owners = this.get(ContainerOwnersService);
  readonly failures = this.get(ContainerFailuresService);
  readonly containers = this.get(ContainersService);
  readonly resources = this.get(ContainerResourcesService);
  readonly actions = this.get(ContainerActionsService);

  readonly reset = (): void => {
    jest.clearAllMocks();
    this.projectOwners.length = 0;
    this.ssh.waitUntilReachable.mockResolvedValue(undefined);
    this.addonModules.has.mockReturnValue(true);
    this.samples.listLatestPoints.mockResolvedValue([]);
    this.summaries.findByItemId.mockResolvedValue(null);
    this.auditLog.log.mockResolvedValue(undefined);
    this.docker.isInstalling.mockReturnValue(false);
    this.composeProjects.listOwnedByItem.mockResolvedValue([]);
    this.subscriptions.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'active',
    });
    this.subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([
      {
        status: 'active',
        addon: {
          id: 'addon-1',
          key: 'container-manager',
          moduleKey: 'container-manager',
          implementationType: 'module',
          name: 'Containers',
        },
      },
    ]);
    this.serviceRecords.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: '1.2.3.4' },
    });
  };
}

export function createHostServices(): HostServices {
  return new HostServices();
}
