import { CONTAINER_MANAGER_API, type ContainerManagerApi } from '@decabill/container-manager-api';
import { Inject, Injectable } from '@nestjs/common';

import { LEASE_SECONDS, SETTLE_LIMIT_MS, SYSTEM_ACTOR } from '../../constants/app-store-swarm-operations.constants';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreWebCleanupsRepository } from '../../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../../repositories/app-store-web-entries.repository';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type {
  SwarmOperationPlan,
  SwarmOperationOutcome,
  SwarmOperationWork,
} from '../../types/app-store-swarm-operation.types';
import {
  crashedService,
  crashSentence,
  healthOf,
  stableAfter,
  watchCrashes,
} from '../../utils/swarms/app-store-swarm-operation.utils';
import { lateSentence } from '../../utils/swarms/app-store-swarm-state.utils';
import { hasWebAddress } from '../../utils/swarms/app-store-web-cleanups.utils';
import { SwarmOperationError } from '../../utils/swarms/swarm-operation-error.utils';
import { AppStoreEventsService } from '../app-store-events.service';
import { AppStoreReportsService } from '../app-store-reports.service';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';
import { AppStoreSwarmAccessService } from '../swarms/app-store-swarm-access.service';
import { AppStoreWebCleanupsService } from '../web-entry/app-store-web-cleanups.service';
import { AppStoreWebEntryService } from '../web-entry/app-store-web-entry.service';
import { AppStoreWebNamesService } from '../web-entry/app-store-web-names.service';

import { AppStoreSwarmProgressService } from './app-store-swarm-progress.service';
import { AppStoreSwarmRollbackService } from './app-store-swarm-rollback.service';
import { AppStoreSwarmStacksService } from './app-store-swarm-stacks.service';
import { AppStoreSwarmStatusService } from './app-store-swarm-status.service';

/** The phases of an install, a change, an update or a redeployment in a swarm. */
@Injectable()
export class AppStoreSwarmRolloutService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly entries: AppStoreWebEntriesRepository,
    private readonly cleanups: AppStoreWebCleanupsRepository,
    private readonly access: AppStoreSwarmAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly webEntry: AppStoreWebEntryService,
    private readonly webCleanups: AppStoreWebCleanupsService,
    private readonly webNames: AppStoreWebNamesService,
    private readonly events: AppStoreEventsService,
    private readonly reports: AppStoreReportsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly rollback: AppStoreSwarmRollbackService,
    private readonly status: AppStoreSwarmStatusService,
    private readonly stacks: AppStoreSwarmStacksService,
    private readonly progress: AppStoreSwarmProgressService,
  ) {}

  async deploy(work: SwarmOperationWork): Promise<SwarmOperationOutcome> {
    switch (work.operation.progress.phase ?? 'prepare') {
      case 'deploying':
        return await this.deploying(work);
      case 'settling':
        return await this.settling(work);
      case 'finishing':
        return await this.finishing(work);
      case 'rolling_back':
        return await this.rollback.rollingBack(work);
      default:
        return await this.prepare(work);
    }
  }

  private async prepare(work: SwarmOperationWork): Promise<SwarmOperationOutcome> {
    const { operation, installation, context, log } = work;

    if (context.blocker) {
      return await this.progress.wait(work, context.blocker === 'suspended' ? 'waiting_suspended' : 'waiting_store');
    }

    const version = operation.params.targetVersion ?? installation.version;

    if (!installation.repositoryId) throw new SwarmOperationError('failed', 'The template repository was removed.');

    const template = await this.catalog.requireVersion(installation.repositoryId, installation.app, version);

    if (!template.installable) {
      throw new SwarmOperationError(
        'failed',
        `Version ${version} cannot be installed because it failed the policy check.`,
      );
    }

    if (operation.kind === 'update' && installation.lastDeployedAt) {
      await this.stacks.runSteps(
        work,
        template.manifest.updates.steps.filter((step) => step.phase === 'before'),
      );
    }

    const target = { ...installation, bindings: operation.progress.bindings ?? installation.bindings };
    const service = await this.access.entryService(context);

    // Kept before it is used: generated secrets have to be the same when this is done again.
    if (!operation.planned?.composeYaml) {
      const planned = await this.planner.plan({
        installation: target,
        manifest: template.manifest,
        composeYaml: template.composeSwarmYaml ?? template.composeYaml,
        bindings: target.bindings,
        userValues: installation.userValues,
        previous: installation.values,
        regenerate: installation.regenerate,
        service,
        swarm: await this.access.scope(context),
        owner: this.planner.owner(installation.id),
      });

      await this.operations.saveLeased(operation, LEASE_SECONDS, {
        planned: {
          version: template.version,
          appVersion: template.manifest.appVersion,
          values: planned.values,
          outputs: planned.outputs,
          composeYaml: planned.composeYaml,
          envFile: planned.env,
          routes: planned.routes,
        },
        progress: {
          ...operation.progress,
          base: (await this.stacks.ownStack(installation))?.revision ?? 0,
          before: installation.lastDeployedAt ? await this.stacks.runningTasks(installation) : [],
        },
      });
    }

    const plan = operation.planned as SwarmOperationPlan;

    // Certificates are requested as soon as the routes are there, so the names come first.
    if (service && (hasWebAddress(target) || installation.webServer)) {
      await this.webNames.applyNames(target, service, operation, log);
      installation.webServer = target.webServer;
    }

    log.push(`Deploying ${installation.project} (${installation.app} ${version})`);

    const revision = await this.stacks.deployOnce(work, plan, operation.progress.volumes);

    await this.progress.enter(operation, 'deploying', { revision });

    return await this.deploying(work);
  }

  /** The stack is on its way to Docker. */
  private async deploying(work: SwarmOperationWork): Promise<SwarmOperationOutcome> {
    const { operation } = work;
    const state = await this.stacks.stackState(work);

    if (state.at === 'waiting') return await this.progress.wait(work, state.code, state.message);

    if (state.at === 'failed') return await this.rollback.giveUp(work, 'deploy_failed', state.message);

    if (state.at === 'deployed') {
      if (operation.kind === 'redeploy') {
        await this.containers.swarms.restartOwned(
          work.installation.swarmId,
          this.planner.owner(work.installation.id),
          work.installation.project,
          SYSTEM_ACTOR,
        );
      }

      await this.progress.enter(operation, 'settling', { crashes: undefined });
    }

    await this.progress.show(work);

    return 'again';
  }

  /** Docker starts the containers on the servers. */
  private async settling(work: SwarmOperationWork, now = Date.now()): Promise<SwarmOperationOutcome> {
    const { operation, installation } = work;
    const { progress } = operation;
    // Asked every few seconds for every application: once is enough when no manager answers.
    const services = (
      await this.containers.hosts.inBackground(
        async () => await this.containers.swarms.findRuntime(installation.swarmId, installation.project),
      )
    )?.get(installation.project);
    const health = services ? healthOf(services) : null;
    const crashes = services ? watchCrashes(services, progress.crashes, now) : progress.crashes;
    const crashed = services && crashes ? crashedService(services, crashes, progress.before ?? [], now) : null;
    const late = now - Date.parse(progress.since ?? '') > SETTLE_LIMIT_MS;
    const same = !!health?.healthy && progress.tasks === health.tasks;

    if (same && now - Date.parse(progress.tasksSince ?? '') >= stableAfter(crashes)) {
      return await this.settled(work, true);
    }

    await this.progress.show(work, health, {
      crashes,
      ...(same
        ? {}
        : health?.healthy
          ? { tasks: health.tasks, tasksSince: new Date(now).toISOString() }
          : { tasks: undefined, tasksSince: undefined }),
    });

    if (!late && !crashed) return 'again';

    // A manager that does not answer says nothing about the application.
    if (!health) return await this.progress.wait(work, 'waiting_swarm');

    const reason = services && crashed ? crashSentence(crashed, services) : lateSentence(health);

    return operation.kind === 'update'
      ? await this.rollback.giveUp(work, 'services_missing', reason)
      : await this.settled(work, false, reason);
  }

  /** The new version becomes the one of the installation. */
  private async settled(work: SwarmOperationWork, settled: boolean, failure?: string): Promise<SwarmOperationOutcome> {
    const { operation, installation } = work;
    const plan = operation.planned as SwarmOperationPlan;
    const update = operation.kind === 'update';
    const next: Partial<AppStoreSwarmInstallation> = {
      ...(update
        ? {
            previousVersion: installation.version,
            previousComposeYaml: installation.composeYaml,
            previousEnvFile: installation.envFile,
            previousValues: installation.values,
            bindings: operation.progress.bindings ?? installation.bindings,
          }
        : {}),
      version: plan.version,
      appVersion: plan.appVersion,
      values: plan.values,
      outputs: plan.outputs,
      composeYaml: plan.composeYaml,
      envFile: plan.envFile,
      routes: plan.routes,
      regenerate: [],
      lastDeployedAt: new Date(),
    };

    await this.progress.enter(operation, 'finishing', { settled, failure }, next);
    Object.assign(installation, next);

    return await this.finishing(work);
  }

  private async finishing(work: SwarmOperationWork): Promise<SwarmOperationOutcome> {
    const { operation, installation, log } = work;

    if (operation.kind === 'update' && installation.repositoryId && operation.progress.settled) {
      const { manifest } = await this.catalog.requireVersion(
        installation.repositoryId,
        installation.app,
        installation.version,
      );

      await this.stacks.runSteps(
        work,
        manifest.updates.steps.filter((step) => step.phase === 'after'),
      );
    }

    // It has no web address any more: gateway, records, random addresses and the network go.
    if (!hasWebAddress(installation) && installation.webServer) {
      await this.cleanups.add(await this.webCleanups.leftovers(installation));
      await this.installations.updateStatus(installation.id, { webServer: null, gateways: {}, webError: null });
      installation.webServer = null;
    }

    if (await this.entries.find(installation.swarmId)) {
      // The containers of the web entry are checked with every change, so that a broken address is not found later.
      if (!(await this.webEntry.sync(installation.swarmId))) return 'again';

      installation.webError = (await this.installations.findById(installation.id))?.webError ?? null;
    }

    await this.progress.keepNames(installation);

    const { settled, failure } = operation.progress;
    const status = await this.status.refresh(installation, { settled, failure });

    await this.progress.finish(operation);
    log.push(status ? (status.statusMessage ?? 'The application runs') : 'The swarm does not answer');

    // It is there, but it does not work.
    if (!settled && status && status.status !== 'running') {
      const errorMessage = status.statusMessage ?? '';

      await this.reports.failed(
        installation,
        { operation: operation.kind, errorMessage },
        { swarmName: work.context.swarm.name },
      );
      await this.reports.audit(installation, operation, 'warn', errorMessage);

      return 'done';
    }

    this.events.installation(
      operation.kind === 'install' ? 'app_installation.installed' : 'app_installation.updated',
      installation,
      {
        operation: operation.kind,
        ...(operation.kind === 'update' ? { previousVersion: installation.previousVersion } : {}),
      },
    );
    await this.reports.audit(installation, operation, 'info');

    return 'done';
  }
}
