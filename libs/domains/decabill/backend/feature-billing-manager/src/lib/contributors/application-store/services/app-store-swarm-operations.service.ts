import { randomUUID } from 'node:crypto';

import {
  CONTAINER_MANAGER_API,
  type ContainerManagerApi,
  type OwnedStackInfo,
  type SwarmInfo,
  type SwarmServiceRuntime,
} from '@decabill/container-manager-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { APP_STORE_MODULE_KEY, type AppInstallationStatusCode } from '../constants/application-store.constants';
import type { AppStoreSwarmInstallation } from '../entities/app-store-installation.entity';
import type { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import {
  AppStoreOperationsRepository,
  type AppStoreSwarmOperation,
  LostLeaseError,
} from '../repositories/app-store-operations.repository';
import {
  AppStoreSwarmChangesRepository,
  hostnamesOf,
  SwarmChangeConflict,
} from '../repositories/app-store-swarm-changes.repository';
import { AppStoreWebCleanupsRepository } from '../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';
import { errorMessage } from '../utils/app-store-errors.utils';
import { logTail } from '../utils/app-store-host.utils';
import {
  crashedService,
  crashSentence,
  healthOf,
  missingSentence,
  stableAfter,
  statusOf,
  type SwarmAppHealth,
  type SwarmAppStatus,
  type SwarmOperationPhase,
  type SwarmOperationPlan,
  type SwarmOperationProgress,
  volumesSentence,
  WAITING_MESSAGES,
  watchCrashes,
} from '../utils/app-store-swarm-operation.utils';
import { inParallel, JobRuns, PARALLEL_LIMIT, withinTime } from '../utils/background-work.utils';

import { AppStoreCatalogService } from './app-store-catalog.service';
import { AppStoreEventsService } from './app-store-events.service';
import { AppStoreOperationsService } from './app-store-operations.service';
import { AppStorePlannerService } from './app-store-planner.service';
import { AppStoreSwarmAccessService, type AppStoreSwarmContext } from './app-store-swarm-access.service';
import { AppStoreWebEntryService, hasWebAddress, leftover } from './app-store-web-entry.service';

/** Kept alive while a step is made; a process that stopped is replaced after it. */
const LEASE_SECONDS = 3 * 60;
const HEARTBEAT_MS = 45_000;
const STEP_TIMEOUT_MS = 10 * 60_000;
/** Images are downloaded in this time as well. */
const SETTLE_LIMIT_MS = 15 * 60_000;
/** The swarm finishes its current work first, then the data can be deleted. */
const DELETE_LIMIT_MS = 3 * 60_000;
/** What looks wrong is looked at again after this time: containers are replaced in normal operation as well. */
const SECOND_LOOK_MS = 10_000;
/** Services need a moment after a swarm became active: what did not run is looked at with every job for this long. */
const RETURN_MS = 3 * 60_000;
const POLL_MS = 5_000;
/** A round over all swarms of a tenant waits this long for the slowest. */
const ROUND_MS = 5_000;
/** The process that took a request follows it for this long, then the job does. */
const FOLLOW_MS = 20 * 60_000;
/** A request and its operation are saved together: without one, a status that says it is being changed is an old one. */
const STALE_MS = 5 * 60_000;
const CHANGING: readonly AppStoreSwarmInstallation['status'][] = [
  'queued',
  'waiting',
  'installing',
  'updating',
  'removing',
];
/** What an application gets over on its own. A failed change stays one, even when the version before runs. */
const PASSING: readonly AppInstallationStatusCode[] = [
  'waiting_swarm',
  'waiting_volumes',
  'services_missing',
  'services_down',
  'web_entry_missing',
  'web_entry_problem',
];
/** Access was checked with the request. */
const SYSTEM = { asAdmin: true } as const;

/** `again`: look soon; `wait`: something else has to happen first; `done`: the operation is finished. */
type Outcome = 'again' | 'wait' | 'done';

class SwarmOperationError extends Error {
  constructor(
    readonly code: AppInstallationStatusCode,
    message: string,
  ) {
    super(message);
  }
}

interface Follower {
  until: number;
  /** Something new was queued since the last look. */
  kicked: boolean;
}

/** What is known about a swarm at one moment. */
interface Facts {
  runtime: Map<string, SwarmServiceRuntime[]>;
  stacks: Map<string, OwnedStackInfo>;
  entry: AppStoreWebEntryEntity | null;
}

interface Work {
  operation: AppStoreSwarmOperation;
  installation: AppStoreSwarmInstallation;
  context: AppStoreSwarmContext;
  log: string[];
}

/**
 * Operations of installations in swarms. Docker works in the background there, so every operation is a row of short
 * steps, kept in the database: the process that took the request follows it, the reconcile job continues whatever is
 * left. The installation keeps the version that runs until the new one does, and an update that does not get running
 * goes back to it.
 *
 * A process can stop at any point, and another one begins the phase again. So every phase can be repeated: it first
 * writes down what it is about to do, then does it, and looks whether it is done already where doing it twice would not
 * be the same as once.
 */
@Injectable()
export class AppStoreSwarmOperationsService {
  private readonly logger = new Logger(AppStoreSwarmOperationsService.name);
  private readonly followed = new Map<string, Follower>();
  /** Swarms this process works on, with their tenants. */
  private readonly working = new Map<string, string>();
  private readonly jobs = new JobRuns();
  /** State of the swarms at the last look, and until when their applications are looked at again after it got better. */
  private readonly returning = new Map<string, { state: SwarmInfo['state']; until: number }>();
  /** Specs do not wait. */
  secondLookMs = SECOND_LOOK_MS;

  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly entries: AppStoreWebEntriesRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly cleanups: AppStoreWebCleanupsRepository,
    private readonly access: AppStoreSwarmAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
    private readonly runner: AppStoreOperationsService,
    private readonly webEntry: AppStoreWebEntryService,
    private readonly events: AppStoreEventsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
  ) {}

  /** Follows the open operations of the tenant in the background. */
  kick(): void {
    const tenantId = getRequiredTenantId();
    const running = this.followed.get(tenantId);
    const follower = running ?? { until: 0, kicked: true };

    Object.assign(follower, { until: Date.now() + FOLLOW_MS, kicked: true });

    if (running) return;

    this.followed.set(tenantId, follower);
    void this.follow(follower)
      .catch((error: unknown) => this.logger.warn(`Applications in swarms: ${errorMessage(error)}`))
      .finally(() => this.followed.delete(tenantId));
  }

  private async follow(follower: Follower): Promise<void> {
    for (;;) {
      follower.kicked = false;

      const followed = await this.followEntries();
      const again = (await this.advanceAll()) || followed;

      if (follower.kicked) continue;

      if (!again || Date.now() > follower.until) return;

      await new Promise((resolve) => setTimeout(resolve, POLL_MS).unref());
    }
  }

  /** Job: continues what is open, repairs web entries, cleans up after dissolved swarms. */
  async reconcileTenant(): Promise<void> {
    await this.followEntries();
    await this.advanceAll();
    await this.forgetDissolved();
    await this.jobs.run(`entries:${getRequiredTenantId()}`, async () => {
      // Its applications do not have to wait for the next collection to say that nobody reaches them, or can again.
      await this.collectSwarms(await this.webEntry.reconcile());
    });

    const returned = await this.returned();

    if (returned.length > 0) {
      await this.jobs.run(
        `returned:${getRequiredTenantId()}`,
        async () => await this.collectSwarms(returned, { onlyRecovered: true }),
      );
    }
  }

  /** Swarms that can be managed again or just became active, with applications that did not run before and may do now. */
  private async returned(now = Date.now()): Promise<string[]> {
    const rows = (await this.installations.findAllInSwarms()).filter(isCollected);
    const codes = new Map<string, Set<AppInstallationStatusCode>>();
    const found: string[] = [];

    for (const { swarmId, statusCode } of rows) {
      const known = codes.get(swarmId) ?? new Set();

      if (statusCode && PASSING.includes(statusCode)) known.add(statusCode);

      codes.set(swarmId, known);
    }

    for (const { id, state } of await this.containers.swarms.listByIds([...codes.keys()])) {
      const last = this.returning.get(id);

      if (isOutOfReach({ state })) {
        this.returning.set(id, { state, until: 0 });
        continue;
      }

      const better = last
        ? isOutOfReach(last) || (state === 'active' && last.state !== 'active')
        : // This process started in the meantime.
          !!codes.get(id)?.has('waiting_swarm');
      const until = better ? now + RETURN_MS : (last?.until ?? 0);

      this.returning.set(id, { state, until });

      if (now <= until && codes.get(id)?.size) found.push(id);
    }

    return found;
  }

  /**
   * One step of every open operation, swarms beside each other; true: some of them go on soon. A swarm that takes long
   * is not waited for: it goes on by itself, and the others with the next round.
   */
  async advanceAll(): Promise<boolean> {
    const tenantId = getRequiredTenantId();
    const busy = [...this.working.values()].filter((tenant) => tenant === tenantId).length;
    const open = await this.operations.findOpenInSwarms();
    const free = open.filter(({ swarmId }) => !this.working.has(swarmId));
    let again = free.length < open.length;
    const done = await withinTime(
      inParallel(
        [...new Set(free.map(({ swarmId }) => swarmId))],
        (swarmId) => swarmId,
        async (swarmId) => {
          // Another round was faster.
          if (this.working.has(swarmId)) return;

          this.working.set(swarmId, tenantId);

          try {
            for (const { id } of free.filter((entry) => entry.swarmId === swarmId)) {
              if ((await this.advance(id)) === 'again') again = true;
            }
          } finally {
            this.working.delete(swarmId);
          }
        },
        Math.max(1, PARALLEL_LIMIT - busy),
      ),
      ROUND_MS,
    );

    return again || !done;
  }

  private async advance(id: string): Promise<Outcome> {
    const token = randomUUID();
    const operation = await this.operations.lease(id, token, LEASE_SECONDS);

    // Another process has it for the moment.
    if (!operation) return 'again';

    const heartbeat = setInterval(
      () => void this.operations.beat(id, token, LEASE_SECONDS).catch(() => undefined),
      HEARTBEAT_MS,
    );

    try {
      return await this.step(operation);
    } catch (error) {
      if (!(error instanceof LostLeaseError)) throw error;

      this.logger.warn(`Application Store ${operation.kind} ${id}: ${error.message}`);

      return 'again';
    } finally {
      clearInterval(heartbeat);
    }
  }

  private async step(operation: AppStoreSwarmOperation): Promise<Outcome> {
    const installation = (await this.installations.findById(
      operation.installationId,
    )) as AppStoreSwarmInstallation | null;

    if (!installation) return 'done';

    const log: string[] = operation.log ? [operation.log] : [];
    let work: Work | null = null;
    let outcome: Outcome;

    try {
      const context = await this.access.find(operation.swarmId);

      // Dissolved: see forgetDissolved.
      if (context) {
        work = { operation, installation, context, log };
        operation.startedAt ??= new Date();
        outcome = operation.kind === 'uninstall' ? await this.uninstall(work) : await this.deploy(work);
      } else {
        outcome = 'wait';
      }
    } catch (error) {
      if (error instanceof LostLeaseError) throw error;

      await this.fail(operation, installation, log, error, work?.context.swarm.name);
      outcome = 'done';
    }

    await this.operations.release(operation, logTail(log.join('\n')));

    return outcome;
  }

  // ---- install, change, update, redeploy ----

  private async deploy(work: Work): Promise<Outcome> {
    switch (work.operation.progress.phase ?? 'prepare') {
      case 'deploying':
        return await this.deploying(work);
      case 'settling':
        return await this.settling(work);
      case 'finishing':
        return await this.finishing(work);
      case 'rolling_back':
        return await this.rollingBack(work);
      default:
        return await this.prepare(work);
    }
  }

  private async prepare(work: Work): Promise<Outcome> {
    const { operation, installation, context, log } = work;

    if (context.blocker) {
      return await this.wait(work, context.blocker === 'suspended' ? 'waiting_suspended' : 'waiting_store');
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
      await this.runSteps(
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
          base: (await this.ownStack(installation))?.revision ?? 0,
          before: installation.lastDeployedAt ? await this.runningTasks(installation) : [],
        },
      });
    }

    const plan = operation.planned as SwarmOperationPlan;

    // Certificates are requested as soon as the routes are there, so the names come first.
    if (service && (hasWebAddress(target) || installation.webServer)) {
      await this.webEntry.applyNames(target, service, operation, log);
      installation.webServer = target.webServer;
    }

    log.push(`Deploying ${installation.project} (${installation.app} ${version})`);

    const revision = await this.deployOnce(work, plan, operation.progress.volumes);

    await this.enter(operation, 'deploying', { revision });

    return await this.deploying(work);
  }

  private async runningTasks({ swarmId, project }: AppStoreSwarmInstallation): Promise<string[]> {
    const services = (await this.containers.swarms.findRuntime(swarmId, project))?.get(project) ?? [];

    return services.flatMap(({ tasks }) => tasks);
  }

  private async ownStack({ swarmId, id, project }: AppStoreSwarmInstallation): Promise<OwnedStackInfo | null> {
    return await this.containers.swarms.findOwnedStack(swarmId, this.planner.owner(id), project);
  }

  /**
   * Revision of the stack with the given files. When the stack has them since `progress.base`, a process did this
   * before and stopped: answers about volumes ("start empty") must not be given to Docker a second time.
   */
  private async deployOnce(
    { operation, installation }: Work,
    { composeYaml, envFile: env }: Pick<SwarmOperationPlan, 'composeYaml' | 'envFile'>,
    volumes: SwarmOperationProgress['volumes'] = [],
  ): Promise<number> {
    const stack = await this.ownStack(installation);

    if (
      stack &&
      stack.revision > (operation.progress.base ?? 0) &&
      stack.contentHash === this.containers.swarms.hashFiles(composeYaml, env)
    ) {
      return stack.revision;
    }

    const saved = await this.containers.swarms.deployOwned(
      installation.swarmId,
      this.planner.owner(installation.id),
      { name: installation.project, composeYaml, env, volumes },
      { ...SYSTEM, ...(operation.actorUserId ? { actorUserId: operation.actorUserId } : {}) },
    );

    return saved.revision;
  }

  /** The stack is on its way to Docker. */
  private async deploying(work: Work): Promise<Outcome> {
    const { operation } = work;
    const state = await this.stackState(work);

    if (state.at === 'waiting') return await this.wait(work, state.code, state.message);

    if (state.at === 'failed') return await this.giveUp(work, 'deploy_failed', state.message);

    if (state.at === 'deployed') {
      if (operation.kind === 'redeploy') {
        await this.containers.swarms.restartOwned(
          work.installation.swarmId,
          this.planner.owner(work.installation.id),
          work.installation.project,
          SYSTEM,
        );
      }

      await this.enter(operation, 'settling', { crashes: undefined });
    }

    await this.show(work);

    return 'again';
  }

  /** Docker starts the containers on the servers. */
  private async settling(work: Work, now = Date.now()): Promise<Outcome> {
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

    await this.show(work, health, {
      crashes,
      ...(same
        ? {}
        : health?.healthy
          ? { tasks: health.tasks, tasksSince: new Date(now).toISOString() }
          : { tasks: undefined, tasksSince: undefined }),
    });

    if (!late && !crashed) return 'again';

    // A manager that does not answer says nothing about the application.
    if (!health) return await this.wait(work, 'waiting_swarm');

    const reason = services && crashed ? crashSentence(crashed, services) : lateSentence(health);

    return operation.kind === 'update'
      ? await this.giveUp(work, 'services_missing', reason)
      : await this.settled(work, false, reason);
  }

  /** The new version becomes the one of the installation. */
  private async settled(work: Work, settled: boolean, failure?: string): Promise<Outcome> {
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

    await this.enter(operation, 'finishing', { settled, failure }, next);
    Object.assign(installation, next);

    return await this.finishing(work);
  }

  private async finishing(work: Work): Promise<Outcome> {
    const { operation, installation, log } = work;

    if (operation.kind === 'update' && installation.repositoryId && operation.progress.settled) {
      const { manifest } = await this.catalog.requireVersion(
        installation.repositoryId,
        installation.app,
        installation.version,
      );

      await this.runSteps(
        work,
        manifest.updates.steps.filter((step) => step.phase === 'after'),
      );
    }

    // It has no web address any more: gateway, records, random addresses and the network go.
    if (!hasWebAddress(installation) && installation.webServer) {
      await this.cleanups.add(await this.webEntry.leftovers(installation));
      await this.installations.updateStatus(installation.id, { webServer: null, gateways: {}, webError: null });
      installation.webServer = null;
    }

    if (await this.entries.find(installation.swarmId)) {
      // The containers of the web entry are checked with every change, so that a broken address is not found later.
      if (!(await this.webEntry.sync(installation.swarmId))) return 'again';

      installation.webError = (await this.installations.findById(installation.id))?.webError ?? null;
    }

    await this.keepNames(installation);

    const { settled, failure } = operation.progress;
    const status = await this.refresh(installation, { settled, failure });

    await this.finish(operation);
    log.push(status ? (status.statusMessage ?? 'The application runs') : 'The swarm does not answer');

    // It is there, but it does not work.
    if (!settled && status && status.status !== 'running') {
      const errorMessage = status.statusMessage ?? '';

      this.events.installation('app_installation.failed', installation, { operation: operation.kind, errorMessage });
      await this.runner.sendFailureEmail(installation, operation.kind, { swarmName: work.context.swarm.name });
      await this.runner.audit(installation, operation, 'warn', errorMessage);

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
    await this.runner.audit(installation, operation, 'info');

    return 'done';
  }

  /** An update goes back to the version before; everything else stays as it is. */
  private async giveUp(work: Work, code: AppInstallationStatusCode, reason: string): Promise<Outcome> {
    const { operation, installation, log } = work;

    if (operation.kind !== 'update' || !installation.composeYaml || installation.envFile === null) {
      throw new SwarmOperationError(code, reason);
    }

    log.push(`The update failed, restoring ${installation.version}: ${reason}`);
    await this.enter(operation, 'rolling_back', {
      failure: reason,
      revision: undefined,
      base: (await this.ownStack(installation))?.revision ?? 0,
    });

    return await this.rollingBack(work);
  }

  private async rollingBack(work: Work): Promise<Outcome> {
    const { operation, installation, context, log } = work;
    const { version, webServer, composeYaml, envFile } = installation;
    const reason = operation.progress.failure ?? '';

    if (operation.progress.revision === undefined) {
      try {
        const service = await this.access.entryService(context);

        if (service && webServer) await this.webEntry.applyNames(installation, service, operation, log);

        const revision = await this.deployOnce(work, { composeYaml: composeYaml ?? '', envFile: envFile ?? '' });

        await this.progress(operation, { revision });
      } catch (error) {
        if (error instanceof LostLeaseError) throw error;

        throw new SwarmOperationError('rollback_failed', rollbackFailed(version, reason, errorMessage(error)));
      }
    }

    const state = await this.stackState(work);

    if (state.at === 'waiting') return await this.wait(work, state.code, state.message);

    if (state.at === 'failed') {
      throw new SwarmOperationError('rollback_failed', rollbackFailed(version, reason, state.message));
    }

    if (state.at === 'on_its_way') return 'again';

    throw new SwarmOperationError(
      'rolled_back',
      `The update failed and version ${version} was restored. Reason: ${reason}`,
    );
  }

  // ---- uninstall ----

  private async uninstall(work: Work): Promise<Outcome> {
    const { operation, installation, context, log } = work;
    const owner = this.planner.owner(installation.id);

    if (operation.progress.phase !== 'cleaning') {
      if (operation.progress.phase !== 'removing') {
        // Asked before the stack goes: afterwards nothing tells whose data it was.
        const volumeIds = await this.containers.swarms.listOwnedVolumes(
          installation.swarmId,
          owner,
          installation.project,
          SYSTEM,
        );

        await this.enter(
          operation,
          'removing',
          { volumeIds: [...new Set([...(operation.progress.volumeIds ?? []), ...volumeIds])] },
          { status: 'removing' },
        );
        log.push(`Removing ${installation.project}${operation.params.deleteData ? ' with its data' : ''}`);
      }

      // Visitors first. Whatever does not work is repeated after the application is gone.
      if (!operation.progress.unrouted && installation.webServer) {
        if (!(await this.webEntry.sync(installation.swarmId))) return 'again';

        await this.progress(operation, { unrouted: true });
      }

      // Every time: nothing tells whether the process that entered the phase came this far.
      await this.containers.swarms.removeOwned(installation.swarmId, owner, installation.project, {
        ...SYSTEM,
        ...(operation.actorUserId ? { actorUserId: operation.actorUserId } : {}),
      });

      const stack = await this.ownStack(installation);

      if (stack) {
        // It is repeated by the swarm until nothing is in the way any more.
        if (stack.state === 'removing' && stack.error) return await this.wait(work, null, sentence(stack.error));

        return isOutOfReach(context.swarm) ? await this.wait(work, 'waiting_swarm') : 'again';
      }

      await this.enter(operation, 'cleaning');
    }

    if (operation.params.deleteData && !(await this.deleteData(work))) return 'again';

    await this.forget(installation);
    await this.webEntry
      .sync(installation.swarmId)
      .catch((error: unknown) =>
        this.logger.warn(`Web entry of swarm ${installation.swarmId} not checked: ${errorMessage(error)}`),
      );
    await this.runner.audit(installation, operation, 'info');

    return 'done';
  }

  /** False: not yet, the swarm is still busy with the removal. */
  private async deleteData({ operation, installation, log }: Work, now = Date.now()): Promise<boolean> {
    for (const volumeId of operation.progress.volumeIds ?? []) {
      try {
        await this.containers.swarms.deleteReleasedVolume(installation.swarmId, volumeId, SYSTEM);
      } catch (error) {
        if (now - Date.parse(operation.progress.since ?? '') < DELETE_LIMIT_MS) return false;

        throw new SwarmOperationError(
          'data_not_deleted',
          `The application was removed, but not all of its data could be deleted. Remove it again to repeat that. Reason: ${errorMessage(error)}`,
        );
      }
    }

    log.push('Data deleted');

    return true;
  }

  /** The row goes; what is left outside of the swarm is written down with it and taken away by the web entry. */
  private async forget(installation: AppStoreSwarmInstallation): Promise<void> {
    await this.changes.forget(installation.id, await this.webEntry.leftovers(installation));
    this.events.installation('app_installation.uninstalled', installation, { operation: 'uninstall' });
  }

  /** The applications of a swarm that does not exist any more went with it. */
  private async forgetDissolved(): Promise<void> {
    const rows = await this.installations.findAllInSwarms();
    const known = new Set(
      (await this.containers.swarms.listByIds(rows.map(({ swarmId }) => swarmId))).map(({ id }) => id),
    );
    const dissolved = rows.filter(({ swarmId }) => !known.has(swarmId));

    for (const row of dissolved) {
      this.returning.delete(row.swarmId);
      await this.forget(row);
    }

    // Whatever does not work is written down and repeated by the job.
    await withinTime(
      inParallel(
        [...new Set(dissolved.map((row) => row.swarmId))],
        (swarmId) => swarmId,
        async (swarmId) => void (await this.webEntry.sync(swarmId)),
      ),
      ROUND_MS,
    );
  }

  // ---- after a change of the entry server ----

  /**
   * Applications that know the address of the entry server, or their own one that changed, get it. They are compared one
   * after the other and crossed off the list; one that is being changed is compared afterwards.
   */
  private async followEntries(): Promise<boolean> {
    let started = false;

    for (const entry of await this.entries.findAll()) {
      if (entry.follow.length === 0) continue;

      const context = await this.access.find(entry.swarmId);

      if (!context) continue;

      for (const id of entry.follow) {
        if (await this.operations.findOpenByInstallation(id)) continue;

        try {
          if (await this.followEntry(id, context, entry)) started = true;
        } catch (error) {
          // Somebody else changes it right now.
          if (error instanceof SwarmChangeConflict) continue;

          this.logger.warn(`Application ${id} not compared with the entry server: ${errorMessage(error)}`);
        }

        entry.follow = entry.follow.filter((other) => other !== id);

        // Another server was chosen meanwhile, with a list of its own.
        if (!(await this.entries.patch(entry, { follow: entry.follow }))) break;
      }
    }

    return started;
  }

  private async followEntry(
    id: string,
    context: AppStoreSwarmContext,
    entry: AppStoreWebEntryEntity,
  ): Promise<boolean> {
    const scope = await this.access.scope(context);
    const app = scope.installations.find((row) => row.id === id) as AppStoreSwarmInstallation | undefined;

    if (!app?.lastDeployedAt || !app.repositoryId || app.status === 'removing') return false;

    const template = await this.catalog.requireVersion(app.repositoryId, app.app, app.version);
    const planned = await this.planner.plan({
      installation: app,
      manifest: template.manifest,
      composeYaml: template.composeSwarmYaml ?? template.composeYaml,
      bindings: app.bindings,
      userValues: app.userValues,
      previous: app.values,
      service: await this.access.entryService(context),
      swarm: scope,
      owner: this.planner.owner(app.id),
    });

    if (
      planned.env === app.envFile &&
      planned.composeYaml === app.composeYaml &&
      JSON.stringify(planned.routes) === JSON.stringify(app.routes)
    ) {
      return false;
    }

    await this.changes.begin({
      swarmId: app.swarmId,
      installationId: app.id,
      patch: { status: 'updating', statusCode: null, statusMessage: null },
      operation: { kind: 'reconfigure', params: {}, progress: {}, actorUserId: null, asAdmin: entry.asAdmin },
      entryGeneration: entry.generation,
    });

    return true;
  }

  // ---- state ----

  /** Job: what runs of every application that is not being changed. */
  async collectTenant(): Promise<void> {
    const all = await this.installations.findAllInSwarms();

    for (const row of all) await this.repairStatus(row);

    const rows = all.filter(isCollected);

    await this.jobs.run(
      `collect:${getRequiredTenantId()}`,
      async () => await this.collectSwarms(rows.map(({ swarmId }) => swarmId)),
    );
  }

  private async collectSwarms(swarmIds: readonly string[], options: { onlyRecovered?: boolean } = {}): Promise<void> {
    await this.containers.hosts.inBackground(
      async () =>
        await inParallel(
          [...new Set(swarmIds)],
          (swarmId) => swarmId,
          async (swarmId) => await this.collectSwarm(swarmId, options),
        ),
    );
  }

  /** `onlyRecovered`: everything else is left to the regular look, it may still be on its way. */
  private async collectSwarm(swarmId: string, { onlyRecovered }: { onlyRecovered?: boolean }): Promise<void> {
    const look = async () =>
      await this.facts(swarmId).catch((error: unknown) => {
        this.logger.debug(`Applications of swarm ${swarmId} not collected: ${errorMessage(error)}`);

        return null;
      });
    const load = async () =>
      (await this.installations.findBySwarm(swarmId)).filter(
        (row) => isCollected(row) && !(onlyRecovered && row.status === 'running'),
      ) as AppStoreSwarmInstallation[];
    let rows = await load();

    if (rows.length === 0) return;

    let facts = await look();

    if (facts && rows.some((row) => row.status === 'running' && !this.keepsRunning(row, facts as Facts))) {
      if (this.secondLookMs) await new Promise((resolve) => setTimeout(resolve, this.secondLookMs));

      [rows, facts] = [await load(), await look()];
    }

    const [swarm] = await this.containers.swarms.listByIds([swarmId]);

    // One look without an answer says nothing; the Containers add-on knows when it is over.
    if (!facts && !(swarm && isOutOfReach(swarm))) return;

    const failed: AppStoreSwarmInstallation[] = [];

    for (const row of rows) {
      if (onlyRecovered && !(facts && stateOf(row, facts).status.status === 'running')) continue;

      // A change may have started meanwhile.
      if (await this.operations.findOpenByInstallation(row.id)) continue;

      const { status, statusCode } = row;
      const unknown = statusCode === 'waiting_swarm';

      // Docker may not have heard of the servers yet.
      if (status === 'running' && facts && this.keepsRunning(row, facts, false)) continue;

      // Its containers may still be on their way after the swarm could not be managed.
      if (unknown && facts && this.isReturning(swarmId) && stateOf(row, facts).status.status !== 'running') continue;

      const before = unknown ? 'running' : status;
      const next = await this.refresh(row, { facts });

      if (next.status === 'running') {
        if (status !== 'running' && statusCode && PASSING.includes(statusCode)) await this.events.recovered(row);
      } else if (next.statusCode !== 'waiting_swarm' && next.status !== before) {
        // That nobody knows its state is no problem of the application: the Containers add-on reports the swarm.
        this.events.installation('app_installation.failed', row, {
          operation: 'status',
          errorMessage: next.statusMessage,
        });

        if (before === 'running') failed.push(row);
      }
    }

    // A server that is lost often concerns several of them: one message.
    if (failed[0]) {
      await this.runner.sendFailureEmail(failed[0], 'status', { swarmName: swarm?.name, others: failed.slice(1) });
    }
  }

  /**
   * It runs, or nobody knows better: after a change of its leader, Docker has to hear of every server first, and after a
   * loss of the majority it takes healthy ones for down in the meantime. `orRuns`: false for only the latter.
   */
  private keepsRunning(row: AppStoreSwarmInstallation, facts: Facts, orRuns = true): boolean {
    if (stateOf(row, facts).status.status === 'running') return orRuns;

    const returning = this.isReturning(row.swarmId);
    const runtime = new Map(
      [...facts.runtime].map(([stack, services]) => [
        stack,
        services.map((service) => ({
          ...service,
          running: service.running + service.lost.unknown + (returning ? service.lost.down : 0),
        })),
      ]),
    );

    return stateOf(row, { ...facts, runtime }).status.status === 'running';
  }

  private isReturning(swarmId: string, now = Date.now()): boolean {
    return now <= (this.returning.get(swarmId)?.until ?? 0);
  }

  /** An application that says it is being changed although nothing is going on could not be changed for ever. */
  private async repairStatus(row: AppStoreSwarmInstallation, now = Date.now()): Promise<void> {
    if (!CHANGING.includes(row.status) || now - (row.updatedAt?.getTime() ?? 0) < STALE_MS) return;

    if (await this.operations.findOpenByInstallation(row.id)) return;

    const current = await this.installations.findById(row.id);

    if (!current || !CHANGING.includes(current.status)) return;

    row.status = row.lastDeployedAt ? 'degraded' : 'failed';
    await this.installations.updateStatus(row.id, {
      status: row.status,
      statusCode: 'failed',
      statusMessage: 'The last change was interrupted. Repeat it or remove the application.',
    });
  }

  private async facts(swarmId: string): Promise<Facts | null> {
    const [runtime, stacks, entry] = await Promise.all([
      this.containers.swarms.findRuntime(swarmId),
      this.containers.swarms.listOwnedStacks([swarmId], APP_STORE_MODULE_KEY),
      this.entries.find(swarmId),
    ]);

    return runtime ? { runtime, stacks, entry } : null;
  }

  /** Saves what runs. */
  private async refresh(
    installation: AppStoreSwarmInstallation,
    options: {
      /** Known already; null: no manager answers. */
      facts?: Facts | null;
      /** After a change: its containers run steadily, or why nobody waits for that any longer. */
      settled?: boolean;
      failure?: string;
    } = {},
  ): Promise<SwarmAppStatus> {
    const facts = options.facts === undefined ? await this.facts(installation.swarmId) : options.facts;

    if (!facts) {
      const unknown: SwarmAppStatus = {
        status: 'degraded',
        statusCode: 'waiting_swarm',
        statusMessage: 'The swarm does not answer, so the state of the application is not known.',
      };

      await this.installations.updateStatus(installation.id, unknown);

      return unknown;
    }

    const { health, status } = stateOf(installation, facts, options);

    await this.installations.updateStatus(installation.id, {
      ...status,
      runningCount: health.running,
      containerCount: health.wanted,
      lastCheckedAt: new Date(),
    });

    return status;
  }

  private async stackState({
    operation,
    installation,
    context,
  }: Work): Promise<
    | { at: 'on_its_way' | 'deployed' }
    | { at: 'waiting'; code: keyof typeof WAITING_MESSAGES; message?: string }
    | { at: 'failed'; message: string }
  > {
    const stack = await this.ownStack(installation);

    if (!stack) return { at: 'failed', message: 'The stack of the application was removed from the swarm.' };

    if (stack.state === 'failed') {
      return { at: 'failed', message: sentence(stack.error ?? 'Docker refused the application') };
    }

    if (stack.state === 'blocked') return { at: 'waiting', ...blockedBy(stack) };

    if (stack.state === 'deployed' && stack.revision >= (operation.progress.revision ?? 0)) return { at: 'deployed' };

    return !context.swarm.started ||
      isOutOfReach(context.swarm) ||
      ['planned', 'starting'].includes(context.swarm.state)
      ? { at: 'waiting', code: 'waiting_swarm' }
      : { at: 'on_its_way' };
  }

  // ---- helpers ----

  private async runSteps(
    { operation, installation, log }: Work,
    steps: ReadonlyArray<{ name: string; phase: string; service: string; command: string[] }>,
  ): Promise<void> {
    for (const [index, step] of steps.entries()) {
      const key = `${step.phase}:${index}:${step.name}`;
      const done = operation.progress.steps ?? [];

      if (done.includes(key)) continue;

      // Still this process? Another one must not start the same step beside it.
      await this.progress(operation, {});
      log.push(`Update step: ${step.name}`);

      const result = await this.containers.swarms
        .execInService(installation.swarmId, installation.project, step.service, step.command, {
          timeoutMs: STEP_TIMEOUT_MS,
        })
        .catch((error: unknown) => ({ code: 1, stdout: '', stderr: errorMessage(error) }));

      log.push(logTail(result.stdout, 1000));

      if (result.code !== 0) {
        throw new SwarmOperationError('step_failed', `The step "${step.name}" failed: ${logTail(result.stderr, 300)}`);
      }

      await this.progress(operation, { steps: [...done, key] });
    }
  }

  private async progress(
    operation: AppStoreSwarmOperation,
    change: SwarmOperationProgress,
    installation?: Partial<AppStoreSwarmInstallation>,
  ): Promise<void> {
    await this.operations.saveLeased(
      operation,
      LEASE_SECONDS,
      { progress: { ...operation.progress, ...change } },
      installation,
    );
  }

  /** Host names of earlier versions are free for other applications again. */
  private async keepNames({ id, webServer, bindings, routes }: AppStoreSwarmInstallation): Promise<void> {
    if (!webServer) return;

    await this.changes.keepNames(id, {
      itemId: webServer.itemId,
      fqdns: [...new Set([...hostnamesOf(bindings), ...(routes ?? []).map(({ fqdn }) => fqdn)])],
    });
  }

  private async enter(
    operation: AppStoreSwarmOperation,
    phase: SwarmOperationPhase,
    change: SwarmOperationProgress = {},
    installation?: Partial<AppStoreSwarmInstallation>,
  ): Promise<void> {
    operation.status = 'running';
    await this.progress(operation, { ...change, phase, since: new Date().toISOString() }, installation);
  }

  /** The operation stays open; a newer change can take its place. */
  private async wait(work: Work, code: keyof typeof WAITING_MESSAGES | null, message?: string): Promise<Outcome> {
    const { operation } = work;

    operation.status = 'waiting';
    await this.progress(
      operation,
      {},
      {
        status: operation.kind === 'uninstall' ? 'removing' : 'waiting',
        statusCode: code,
        statusMessage: message ?? (code && WAITING_MESSAGES[code]),
      },
    );

    return 'wait';
  }

  /** Something happens: how far it is. Saved with the operation, because another one may have taken its place. */
  private async show(
    { operation }: Work,
    health?: SwarmAppHealth | null,
    change: SwarmOperationProgress = {},
  ): Promise<void> {
    operation.status = 'running';
    await this.progress(operation, change, {
      status: operation.kind === 'install' ? 'installing' : 'updating',
      statusCode: null,
      statusMessage: null,
      ...(health ? { runningCount: health.running, containerCount: health.wanted, lastCheckedAt: new Date() } : {}),
    });
  }

  private async finish(
    operation: AppStoreSwarmOperation,
    failure?: { code: AppInstallationStatusCode; message: string },
    installation?: Partial<AppStoreSwarmInstallation>,
  ): Promise<void> {
    await this.operations.saveLeased(
      operation,
      LEASE_SECONDS,
      {
        status: failure ? 'failed' : 'succeeded',
        error: failure?.message.slice(0, 1500) ?? null,
        errorCode: failure?.code ?? null,
        // Secrets are only kept with the installation.
        planned: null,
        finishedAt: new Date(),
      },
      installation,
    );
  }

  private async fail(
    operation: AppStoreSwarmOperation,
    installation: AppStoreSwarmInstallation,
    log: string[],
    error: unknown,
    swarmName?: string,
  ): Promise<void> {
    const code = error instanceof SwarmOperationError ? error.code : 'failed';
    const message = sentence(errorMessage(error));

    // Another operation may have taken its place: then everything belongs to that one.
    await this.progress(operation, {});

    const status = installation.lastDeployedAt && operation.kind !== 'install' ? 'degraded' : 'failed';

    this.logger.warn(`Application Store ${operation.kind} of ${installation.project} in a swarm failed: ${message}`);
    log.push(message);

    // Before the operation is closed: afterwards nobody comes back to it.
    await this.dropUnused(operation, installation, status === 'failed').catch((cleanupError: unknown) =>
      log.push(`Web addresses not tidied up: ${errorMessage(cleanupError)}`),
    );
    await this.finish(
      operation,
      { code, message },
      {
        status,
        statusCode: code,
        statusMessage: message.slice(0, 500),
      },
    );
    this.events.installation('app_installation.failed', installation, {
      operation: operation.kind,
      errorMessage: message,
    });
    await this.runner.sendFailureEmail(installation, operation.kind, { swarmName });
    await this.runner.audit(installation, operation, 'warn', message);
  }

  /** What only the failed version would have used, and everything in front of an application that never ran. */
  private async dropUnused(
    operation: AppStoreSwarmOperation,
    installation: AppStoreSwarmInstallation,
    neverRan: boolean,
  ): Promise<void> {
    const { webServer } = installation;

    if (operation.kind === 'uninstall') return;

    if (operation.progress.bindings) {
      if (webServer) {
        await this.planner.releaseLeases(
          webServer.itemId,
          installation.id,
          Object.values(installation.bindings.http).map(({ fqdn }) => fqdn),
        );
        await this.keepNames(installation);
      }

      if (!hasWebAddress(installation)) await this.cleanups.add([leftover('network', installation)]);
    }

    if (neverRan && hasWebAddress(installation)) {
      // The addresses stay its own: the installation can be repeated.
      await this.cleanups.add([
        ...(webServer ? [leftover('records', installation, webServer)] : []),
        leftover('network', installation),
      ]);
    }
  }
}

/** Of an application whose data could not be deleted only that is left: nothing that could run, and the hint stays. */
function isCollected({
  status,
  statusCode,
  lastDeployedAt,
}: Pick<AppStoreSwarmInstallation, 'status' | 'statusCode' | 'lastDeployedAt'>): boolean {
  return !!lastDeployedAt && statusCode !== 'data_not_deleted' && ['running', 'degraded', 'stopped'].includes(status);
}

/** No manager can be asked; what runs keeps running. */
function isOutOfReach({ state }: Pick<SwarmInfo, 'state'>): boolean {
  return state === 'unreachable' || state === 'recovering';
}

function blockedBy(stack: OwnedStackInfo): { code: keyof typeof WAITING_MESSAGES; message?: string } {
  return stack.openVolumes > 0
    ? { code: 'waiting_volumes', message: volumesSentence(stack.uncheckedServers) }
    : { code: 'waiting_server', ...(stack.error ? { message: sentence(stack.error).slice(0, 500) } : {}) };
}

function stateOf(
  installation: AppStoreSwarmInstallation,
  { runtime, stacks, entry }: Facts,
  { settled, failure }: { settled?: boolean; failure?: string } = {},
): { health: SwarmAppHealth; status: SwarmAppStatus } {
  const services = runtime.get(installation.project) ?? [];
  // What ends over and over runs for some seconds every time. After a change that was waited for already.
  const health = healthOf(
    settled ? services : services.map((service) => (service.unsteady ? { ...service, running: 0 } : service)),
  );
  const broken = entry?.state === 'problem';
  const status = statusOf(health, {
    openVolumes: stacks.get(installation.id)?.openVolumes ?? 0,
    uncheckedServers: stacks.get(installation.id)?.uncheckedServers,
    web: !hasWebAddress(installation)
      ? 'ok'
      : !entry?.servers.length
        ? 'missing'
        : broken || installation.webError
          ? 'problem'
          : 'ok',
    webError: !broken
      ? installation.webError
      : entry?.problem === 'unreachable'
        ? 'The server that receives them cannot be reached.'
        : null,
  });

  if (!failure || status.statusCode === 'waiting_volumes') return { health, status };

  return {
    health,
    status:
      status.status === 'running'
        ? { status: 'degraded', statusCode: 'services_missing', statusMessage: failure.slice(0, 500) }
        : ['services_missing', 'services_down'].includes(status.statusCode ?? '')
          ? { ...status, statusMessage: failure.slice(0, 500) }
          : status,
  };
}

function lateSentence(health: SwarmAppHealth): string {
  return health.missing.length > 0
    ? missingSentence(health)
    : 'The containers of the application start over and over again.';
}

function rollbackFailed(version: string, reason: string, error: string): string {
  return `The update failed, and version ${version} could not be restored. Reason of the failure: ${reason} Reason now: ${sentence(error)}`;
}

/** Messages of Docker and of other parts end without a full stop. */
function sentence(text: string): string {
  const trimmed = text.trim();

  return !trimmed || /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
