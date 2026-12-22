import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { CONFIG_CHANGE_ERROR_CODES } from '../constants/config-change-error.constants';
import {
  findDependentModules,
  findMissingRequiredModules,
  moduleKeyOfAddon,
  normalizeRequiredModuleKeys,
  sortByModuleDependencies,
} from '../utils/addon-runtime-guard.utils';

import {
  AddonModuleRegistryService,
  type AddonGuardContext,
  type AddonGuardResult,
  type AddonLifecycleContext,
  type AddonReadiness,
} from './addon-module-registry.service';

/** Stable code of a refused activation / removal (module guard or a missing required module). */
export const ADDON_GUARD_REFUSED_CODE = CONFIG_CHANGE_ERROR_CODES.ADDON_GUARD_REFUSED;
/** Stable code of removing a module another active module requires (same code as config-change removals). */
export const ADDON_REQUIRED_CODE = CONFIG_CHANGE_ERROR_CODES.ADDON_REQUIRED;

/** Time budget of one module guard call; slower guards count as a refusal (fail closed). */
export const ADDON_GUARD_TIMEOUT_MS = 5000;
/**
 * Budget of one readiness call. Readiness may need a live host probe (Network Manager detects over SSH with a 60 s
 * timeout), so it must stay above that; `whenReady` keeps polling until its own deadline.
 */
const READINESS_TIMEOUT_MS = 90_000;
const DEFAULT_WHEN_READY_TIMEOUT_MS = 30 * 60 * 1000;
const DEFAULT_WHEN_READY_INTERVAL_MS = 15000;
const MIN_WHEN_READY_INTERVAL_MS = 50;
const MAX_GUARD_MESSAGE_LENGTH = 300;
const GUARD_CODE_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;

/** Refusal surfaced to clients: `code` is a host code, `guardCode` the module's own code (module guards only). */
export interface AddonGuardRefusal {
  code: typeof ADDON_GUARD_REFUSED_CODE | typeof ADDON_REQUIRED_CODE;
  message: string;
  guardCode?: string;
}

export interface AddonWhenReadyOptions {
  /** Give up after this long and return the last state (default 30 min). */
  timeoutMs?: number;
  /** Poll interval (default 15 s). */
  intervalMs?: number;
  /** Extra lifecycle context passed to `readiness` (addon id/key, provider, …). */
  context?: Partial<AddonLifecycleContext>;
  signal?: AbortSignal;
}

/**
 * Generic runtime guards of add-on modules: required modules (`requiredModules`), module activation / removal guards
 * (`guards`) and readiness (`readiness`). Used at order time, by config changes and again by the worker right before
 * provisioning or teardown. Subscription teardown never runs removal guards.
 */
@Injectable()
export class AddonRuntimeGuardService {
  private readonly logger = new Logger(AddonRuntimeGuardService.name);

  constructor(private readonly addonModuleRegistry: AddonModuleRegistryService) {}

  /** Module keys `moduleKey` requires (registered modules only; unknown modules require nothing). */
  requiredModuleKeys(moduleKey: string): string[] {
    const module = this.addonModuleRegistry.get(moduleKey);

    return module ? normalizeRequiredModuleKeys(module.requiredModules, module.key) : [];
  }

  /** Display name of a module (falls back to the key). */
  displayNameOf(moduleKey: string): string {
    return this.addonModuleRegistry.get(moduleKey)?.displayName?.trim() || moduleKey;
  }

  /** Modules in `activeModuleKeys` that require `moduleKey` once it is gone. */
  dependentsOf(moduleKey: string, activeModuleKeys: Iterable<string>): string[] {
    return findDependentModules(moduleKey, activeModuleKeys, (key) => this.requiredModuleKeys(key));
  }

  /**
   * Activation check: every required module must be part of `ctx.activeModuleKeys` (built-in), then the module's
   * `guards.canActivate` runs. Returns the refusal or null.
   */
  async checkCanActivate(ctx: AddonGuardContext): Promise<AddonGuardRefusal | null> {
    const missing = findMissingRequiredModules(ctx.moduleKey, ctx.activeModuleKeys, (key) =>
      this.requiredModuleKeys(key),
    );

    if (missing.length > 0) {
      return {
        code: ADDON_GUARD_REFUSED_CODE,
        message: `${this.displayNameOf(ctx.moduleKey)} requires ${missing.map((key) => this.displayNameOf(key)).join(', ')} on the same service`,
      };
    }

    const guard = this.addonModuleRegistry.get(ctx.moduleKey)?.guards?.canActivate;

    return guard ? await this.runModuleGuard(ctx, 'canActivate', guard) : null;
  }

  /**
   * Removal check: no module that stays active (`ctx.activeModuleKeys`, without the add-ons being removed) may require
   * this module (built-in), then the module's `guards.canDeactivate` runs. Returns the refusal or null.
   */
  async checkCanDeactivate(ctx: AddonGuardContext): Promise<AddonGuardRefusal | null> {
    const dependents = this.dependentsOf(ctx.moduleKey, ctx.activeModuleKeys);

    if (dependents.length > 0) {
      return {
        code: ADDON_REQUIRED_CODE,
        message: `${this.displayNameOf(ctx.moduleKey)} is required by ${dependents.map((key) => this.displayNameOf(key)).join(', ')} and cannot be removed while it stays active`,
      };
    }

    const guard = this.addonModuleRegistry.get(ctx.moduleKey)?.guards?.canDeactivate;

    return guard ? await this.runModuleGuard(ctx, 'canDeactivate', guard) : null;
  }

  /** Throws `400 { statusCode, message, code, guardCode? }` when the activation is refused. */
  async assertCanActivate(ctx: AddonGuardContext): Promise<void> {
    this.throwIfRefused(await this.checkCanActivate(ctx));
  }

  /** Throws `400 { statusCode, message, code, guardCode? }` when the removal is refused. */
  async assertCanDeactivate(ctx: AddonGuardContext): Promise<void> {
    this.throwIfRefused(await this.checkCanDeactivate(ctx));
  }

  /**
   * Runs the activation check for every module add-on of a selection (`activeModuleKeys` defaults to the selection's
   * own module keys plus `alsoActive`).
   */
  async assertSelectionCanActivate(params: {
    addons: ReadonlyArray<{ id: string; implementationType?: string | null; moduleKey?: string | null }>;
    phase: AddonGuardContext['phase'];
    alsoActive?: Iterable<string>;
    subscriptionId?: string;
    subscriptionItemId?: string;
    userId?: string;
  }): Promise<void> {
    const activeModuleKeys = [
      ...new Set([
        ...(params.alsoActive ?? []),
        ...params.addons.map((addon) => moduleKeyOfAddon(addon)).filter((key): key is string => key !== null),
      ]),
    ];

    for (const addon of params.addons) {
      const moduleKey = moduleKeyOfAddon(addon);

      if (!moduleKey) {
        continue;
      }

      await this.assertCanActivate({
        ...(params.subscriptionId ? { subscriptionId: params.subscriptionId } : {}),
        ...(params.subscriptionItemId ? { subscriptionItemId: params.subscriptionItemId } : {}),
        ...(params.userId ? { userId: params.userId } : {}),
        addonId: addon.id,
        moduleKey,
        activeModuleKeys,
        phase: params.phase,
      });
    }
  }

  /** One readiness probe: unknown module → failed, no `readiness` hook → ready, errors/timeouts → pending. */
  async readinessOf(
    subscriptionId: string,
    subscriptionItemId: string | undefined,
    moduleKey: string,
    context?: Partial<AddonLifecycleContext>,
  ): Promise<AddonReadiness> {
    const module = this.addonModuleRegistry.get(moduleKey);

    if (!module) {
      return 'failed';
    }

    if (!module.readiness) {
      return 'ready';
    }

    try {
      const state = await withTimeout(
        module.readiness({
          addonId: '',
          addonKey: moduleKey,
          provider: '',
          ...context,
          subscriptionId,
          ...(subscriptionItemId ? { subscriptionItemId } : {}),
        }),
        READINESS_TIMEOUT_MS,
      );

      return state === 'ready' || state === 'failed' ? state : 'pending';
    } catch (error) {
      this.logger.warn(
        `Readiness of module "${moduleKey}" on subscription ${subscriptionId} failed: ${error instanceof Error ? error.message : String(error)}`,
      );

      return 'pending';
    }
  }

  /**
   * Polls `readiness` of `moduleKey` until it reports `ready` or `failed`, the time budget is used up (returns
   * `pending`) or the signal aborts (returns the last state). Meant for background work of dependents (non-blocking
   * joins); never call it inside a request or a config-change job.
   */
  async whenReady(
    subscriptionId: string,
    subscriptionItemId: string | undefined,
    moduleKey: string,
    options: AddonWhenReadyOptions = {},
  ): Promise<AddonReadiness> {
    const timeoutMs = positiveOr(options.timeoutMs, DEFAULT_WHEN_READY_TIMEOUT_MS);
    const intervalMs = Math.max(
      MIN_WHEN_READY_INTERVAL_MS,
      positiveOr(options.intervalMs, DEFAULT_WHEN_READY_INTERVAL_MS),
    );
    const deadline = Date.now() + timeoutMs;
    let state: AddonReadiness = 'pending';

    for (;;) {
      state = await this.readinessOf(subscriptionId, subscriptionItemId, moduleKey, options.context);

      if (state !== 'pending' || options.signal?.aborted) {
        return state;
      }

      const remaining = deadline - Date.now();

      if (remaining <= 0) {
        return 'pending';
      }

      await sleep(Math.min(intervalMs, remaining), options.signal);
    }
  }

  /** Required modules first (activation order); reverse it for teardown (dependents first). */
  sortByDependencies<T>(entries: readonly T[], moduleKeyOf: (entry: T) => string | null | undefined): T[] {
    return sortByModuleDependencies(entries, moduleKeyOf, (key) => this.requiredModuleKeys(key));
  }

  private async runModuleGuard(
    ctx: AddonGuardContext,
    name: 'canActivate' | 'canDeactivate',
    guard: (ctx: AddonGuardContext) => Promise<AddonGuardResult>,
  ): Promise<AddonGuardRefusal | null> {
    const displayName = this.displayNameOf(ctx.moduleKey);
    let result: AddonGuardResult;

    try {
      result = await withTimeout(
        guard({ ...ctx, activeModuleKeys: [...ctx.activeModuleKeys] }),
        ADDON_GUARD_TIMEOUT_MS,
      );
    } catch (error) {
      this.logger.warn(
        `Guard ${name} of module "${ctx.moduleKey}" failed (${ctx.phase}): ${error instanceof Error ? error.message : String(error)}`,
      );

      return {
        code: ADDON_GUARD_REFUSED_CODE,
        message: `${displayName} could not confirm this change right now. Please try again later.`,
      };
    }

    if (result && result.allowed === true) {
      return null;
    }

    const rawMessage =
      result && typeof (result as { message?: unknown }).message === 'string'
        ? (result as { message: string }).message.trim()
        : '';
    const rawCode =
      result && typeof (result as { code?: unknown }).code === 'string' ? (result as { code: string }).code.trim() : '';

    return {
      code: ADDON_GUARD_REFUSED_CODE,
      message: (rawMessage || `${displayName} does not allow this change`).slice(0, MAX_GUARD_MESSAGE_LENGTH),
      ...(GUARD_CODE_PATTERN.test(rawCode) ? { guardCode: rawCode } : {}),
    };
  }

  private throwIfRefused(refusal: AddonGuardRefusal | null): void {
    if (refusal) {
      throw new BadRequestException({ statusCode: 400, ...refusal });
    }
  }
}

function positiveOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms);

    function done(): void {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }

    signal?.addEventListener('abort', done, { once: true });
  });
}
