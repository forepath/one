import { randomUUID } from 'node:crypto';

import {
  CONTAINER_MANAGER_API,
  type ContainerHostTarget,
  type ContainerManagerApi,
} from '@decabill/container-manager-api';
import { Inject, Injectable } from '@nestjs/common';

import { LISTENING_PORTS_SCRIPT } from '../../constants/app-store-host.constants';
import { HOST_SCRIPT_TIMEOUT_MS } from '../../constants/app-store-operations.constants';
import { INGRESS_INSTALLATION_NAME } from '../../constants/application-store.constants';
import type { AppStoreOperationEntity } from '../../entities/app-store-operation.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import type { AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppStoreServerInstallation } from '../../types/app-store-installation.types';
import { notInstallableText } from '../../utils/app-store-catalog.utils';
import { errorMessage } from '../../utils/app-store-errors.utils';
import {
  hostPreparationScript,
  logTail,
  oneTimeServices,
  isPortInUse,
  parseListeningPorts,
  updateStepScript,
} from '../../utils/app-store-host.utils';
import { OperationError } from '../../utils/operation-error.utils';
import { AppStoreAccessService } from '../app-store-access.service';
import { AppStoreEventsService } from '../app-store-events.service';
import { AppStoreReportsService } from '../app-store-reports.service';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';

import { AppStoreExposureService } from './app-store-exposure.service';
import { AppStoreHostChecksService } from './app-store-host-checks.service';

/**
 * Installs, updates and changes applications on a server through Containers (the projects are owned by the store). A
 * failed update restores the version before.
 */
@Injectable()
export class AppStoreDeploymentService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly access: AppStoreAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly events: AppStoreEventsService,
    private readonly reports: AppStoreReportsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly hostChecks: AppStoreHostChecksService,
    private readonly exposure: AppStoreExposureService,
  ) {}

  async deploy(
    installation: AppStoreServerInstallation,
    operation: AppStoreOperationEntity,
    log: string[],
  ): Promise<void> {
    const targetVersion = operation.params.targetVersion ?? installation.version;
    const updating = operation.kind === 'update' && targetVersion !== installation.version;

    await this.installations.updateStatus(installation.id, {
      status: operation.kind === 'install' ? 'installing' : 'updating',
      statusMessage: null,
    });

    if (!installation.repositoryId) throw new OperationError('The template repository was removed');

    const template = await this.catalog.requireVersion(installation.repositoryId, installation.app, targetVersion);

    if (!template.installable) throw new OperationError(notInstallableText(template));

    const service = await this.access.assertService(installation.subscriptionId, installation.subscriptionItemId, {
      asAdmin: true,
    });
    const target = await this.containers.hosts.getTarget(installation.subscriptionId, installation.subscriptionItemId);
    const manifest = template.manifest;

    await this.hostChecks.requireCompose(target);

    for (const preparation of manifest.requires.host) {
      log.push(`Preparing the host: ${preparation}`);

      const result = await this.containers.hosts.exec(target, hostPreparationScript(preparation), {
        timeoutMs: HOST_SCRIPT_TIMEOUT_MS,
      });

      if (result.code !== 0) throw new OperationError(`Host preparation ${preparation} failed`);
    }

    const usesIngress =
      installation.role === 'app' && Object.values(installation.bindings.http).some((entry) => entry.enabled);

    if (usesIngress) await this.ensureIngress(service, operation, log);

    await this.hostChecks.checkHost(target, installation, log);

    // Plan with the values of the last render (generated secrets stay).
    const planned = await this.planner.plan({
      installation,
      manifest,
      composeYaml: template.composeYaml,
      bindings: installation.bindings,
      userValues: installation.userValues,
      previous: installation.values,
      regenerate: installation.regenerate,
      service,
      owner: this.planner.owner(installation.id),
    });

    if (updating && installation.lastDeployedAt) {
      await this.runSteps(
        target,
        installation,
        manifest.updates.steps.filter((step) => step.phase === 'before'),
        log,
      );
    }

    await this.exposure.applyDns(service, installation, operation, log);

    const previous = {
      version: installation.version,
      appVersion: installation.appVersion,
      composeYaml: installation.composeYaml,
      envFile: installation.envFile,
      values: installation.values,
    };
    const owner = this.planner.owner(installation.id);

    try {
      log.push(`Deploying ${installation.project} (${installation.app} ${targetVersion})`);
      await this.containers.projects.deployOwned(
        target,
        owner,
        {
          name: installation.project,
          composeYaml: planned.composeYaml,
          env: planned.env,
          pull: true,
          // The one of a former installation has the ports and the network every application needs.
          ...(installation.role === 'ingress' ? { replaceLeftOver: true } : {}),
        },
        { actorUserId: operation.actorUserId ?? undefined, asAdmin: operation.asAdmin },
      );
    } catch (error) {
      if (updating && previous.composeYaml && previous.envFile !== null) {
        log.push(`Deployment failed, restoring ${previous.version}: ${errorMessage(error)}`);

        await this.containers.projects
          .deployOwned(target, owner, {
            name: installation.project,
            composeYaml: previous.composeYaml,
            env: previous.envFile ?? '',
          })
          .catch((rollbackError: unknown) => log.push(`Restoring failed: ${errorMessage(rollbackError)}`));

        throw new OperationError(`The update failed and ${previous.version} was restored: ${errorMessage(error)}`);
      }

      throw error;
    }

    const fresh = ((await this.installations.findById(installation.id)) ?? installation) as AppStoreServerInstallation;

    fresh.version = template.version;
    fresh.appVersion = manifest.appVersion;
    fresh.values = planned.values;
    fresh.outputs = planned.outputs;
    fresh.composeYaml = planned.composeYaml;
    fresh.envFile = planned.env;
    fresh.regenerate = [];
    fresh.lastDeployedAt = new Date();

    if (updating) {
      fresh.previousVersion = previous.version;
      fresh.previousComposeYaml = previous.composeYaml;
      fresh.previousEnvFile = previous.envFile;
      fresh.previousValues = previous.values;
    }

    await this.installations.save(fresh);

    if (updating) {
      await this.runSteps(
        target,
        fresh,
        manifest.updates.steps.filter((step) => step.phase === 'after'),
        log,
      );
    }

    await this.exposure.applyFirewall(service, fresh, log);

    const status = await this.hostChecks.waitForContainers(target, fresh.project, oneTimeServices(fresh.composeYaml));

    await this.installations.updateStatus(fresh.id, {
      status: status.healthy ? 'running' : 'degraded',
      statusMessage: status.healthy ? null : status.message,
      runningCount: status.running,
      containerCount: status.total,
      lastCheckedAt: new Date(),
    });

    if (operation.kind === 'install') {
      this.events.installation('app_installation.installed', fresh, { operation: operation.kind });
    } else {
      this.events.installation('app_installation.updated', fresh, {
        operation: operation.kind,
        ...(updating ? { previousVersion: previous.version } : {}),
      });
    }

    await this.reports.audit(fresh, operation, 'info');
  }

  /** The shared Traefik ingress of the service: installed once, before the first HTTP app. */
  async ensureIngress(
    service: AppStoreServiceContext,
    operation: Pick<AppStoreOperationEntity, 'actorUserId' | 'asAdmin'>,
    log: string[],
  ): Promise<void> {
    const existing = await this.installations.findByItemAndName(service.item.id, INGRESS_INSTALLATION_NAME);

    if (existing?.status === 'running' || existing?.status === 'degraded') return;

    const target = await this.containers.hosts.getTarget(service.subscription.id, service.item.id);
    const listening = parseListeningPorts(
      (await this.containers.hosts.exec(target, LISTENING_PORTS_SCRIPT)).stdout ?? '',
    );

    if (
      !existing &&
      [80, 443].some((port) => isPortInUse(listening, { protocol: 'tcp', port, address: '' })) &&
      !(await this.containers.projects.isLeftOver(target, this.planner.projectName(INGRESS_INSTALLATION_NAME)))
    ) {
      throw new OperationError(
        'Ports 80 and 443 are used by another program on the server (e.g. an integrated stack): the shared ingress cannot start',
      );
    }

    // Official repository first (the catalog lists it first).
    const ingressApp = (await this.catalog.listApps({ includeSystem: true })).find(
      (app) => app.role === 'ingress' && app.latestVersion,
    );

    if (!ingressApp?.latestVersion) throw new OperationError('No ingress template is available in the repositories');

    let ingress = existing;

    if (!ingress) {
      const id = randomUUID();

      ingress = (await this.installations.create({
        id,
        subscriptionId: service.subscription.id,
        subscriptionItemId: service.item.id,
        userId: service.ownerUserId,
        repositoryId: ingressApp.repositoryId,
        repositoryName: ingressApp.repositoryName,
        app: ingressApp.name,
        version: ingressApp.latestVersion,
        appVersion:
          ingressApp.versions.find((version) => version.version === ingressApp.latestVersion)?.appVersion ?? '',
        name: INGRESS_INSTALLATION_NAME,
        project: this.planner.projectName(INGRESS_INSTALLATION_NAME),
        role: 'ingress',
        status: 'installing',
        userValues: {},
        values: null,
        outputs: null,
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
        regenerate: [],
      })) as AppStoreServerInstallation;

      const template = await this.catalog.requireVersion(
        ingressApp.repositoryId,
        ingressApp.name,
        ingressApp.latestVersion,
      );

      ingress.bindings = await this.planner.buildBindings(
        template.manifest,
        {},
        service,
        { asAdmin: true },
        undefined,
        'ingress',
      );
      await this.installations.save(ingress);
    }

    log.push(`Installing the shared ingress (${ingressApp.name} ${ingress.version})`);

    const ingressOperation = await this.operations.create({
      installationId: ingress.id,
      subscriptionItemId: service.item.id,
      kind: 'install',
      status: 'running',
      params: {},
      actorUserId: operation.actorUserId,
      asAdmin: operation.asAdmin,
      startedAt: new Date(),
    });

    try {
      await this.deploy(ingress, ingressOperation, log);
      await this.operations.finish(ingressOperation.id, { status: 'succeeded' });
    } catch (error) {
      await this.operations.finish(ingressOperation.id, {
        status: 'failed',
        error: errorMessage(error).slice(0, 1500),
      });
      await this.installations.updateStatus(ingress.id, {
        status: 'failed',
        statusMessage: errorMessage(error).slice(0, 500),
      });
      throw new OperationError(`The shared ingress could not be installed: ${errorMessage(error)}`);
    }
  }

  private async runSteps(
    target: ContainerHostTarget,
    installation: AppStoreServerInstallation,
    steps: Array<{ name: string; service: string; command: string[] }>,
    log: string[],
  ): Promise<void> {
    for (const step of steps) {
      log.push(`Update step: ${step.name}`);

      const result = await this.containers.hosts.exec(
        target,
        updateStepScript(installation.project, `/opt/compose/${installation.project}`, step.service, step.command),
        { timeoutMs: HOST_SCRIPT_TIMEOUT_MS },
      );

      log.push(logTail(result.stdout, 1000));

      if (result.code !== 0)
        throw new OperationError(`Update step "${step.name}" failed: ${logTail(result.stderr, 300)}`);
    }
  }
}
