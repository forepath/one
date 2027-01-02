import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  type JsonObject,
  migrateConfigV1ToV2,
  normalizeStoredLocks,
  validateOverlayAgainstHeredity,
} from '@forepath/agenstra/shared/util-opencode-config';

import { NETWORK_KEYS } from '../../constants/editor.constants';
import { ConfigurationFacade } from '../../state/configuration/configuration.facade';
import type { OpencodeConfigDto } from '../../types/configuration.types';
import type { EditorMode } from '../../types/editor.types';
import { SecurityPolicyStore } from '../egress-section/security-policy.store';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';
import { ProvidersStore } from '../providers-section/providers.store';

import { AllowDenyStore } from './allow-deny.store';
import { CatalogStore } from './catalog.store';
import { DraftStore } from './draft.store';
import { EditorContextStore } from './editor-context.store';
import { RawJsonStore } from './raw-json.store';
import { SecretsStore } from './secrets.store';

/** Loads and saves the configuration, and knows what is not saved yet. */
@Injectable()
export class EditorSessionStore {
  private readonly draft = inject(DraftStore);
  private readonly rawJson = inject(RawJsonStore);
  private readonly allowDeny = inject(AllowDenyStore);
  private readonly runtime = inject(McpRuntimeStore);
  private readonly catalog = inject(CatalogStore);
  private readonly context = inject(EditorContextStore);
  private readonly secrets = inject(SecretsStore);
  private readonly policy = inject(SecurityPolicyStore);
  private readonly providers = inject(ProvidersStore);
  private readonly facade = inject(ConfigurationFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly mode = signal<EditorMode>('structured');

  readonly modeToggleTitle = computed(() =>
    this.mode() === 'structured'
      ? $localize`:@@opencode-switchToRaw:Switch to raw JSON`
      : $localize`:@@opencode-switchToStructured:Switch to structured editor`,
  );

  readonly canSave = computed(
    () =>
      !this.draft.loading() &&
      !this.draft.saving() &&
      !this.rawJson.rawError() &&
      !this.rawJson.overridesError() &&
      this.isDirty(),
  );

  readonly isDirty = computed(() => {
    if (this.draft.loading()) {
      return false;
    }

    const baseline = this.draft.baselineSnapshot();

    if (!baseline) {
      return false;
    }

    return this.currentSnapshot() !== baseline;
  });

  /** Changes between the form and JSON. Stays where it is as long as the JSON has a mistake. */
  toggleMode(): void {
    if (this.mode() === 'structured') {
      if (!this.rawJson.commitOverrides()) return;

      this.rawJson.showDraft();
      this.rawJson.validateRaw();
      this.mode.set('raw');

      return;
    }

    if (!this.rawJson.commitRawToConfig()) return;

    this.allowDeny.showDefaultModel();
    this.mode.set('structured');
  }

  /** Reads the configuration and forgets what was not saved. */
  load(): void {
    this.draft.loading.set(true);
    this.draft.error.set(null);
    this.draft.baselineSnapshot.set('');
    this.draft.baselineConfig.set({});

    this.facade
      .load(this.context.target())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (config) => {
          this.applyDto(config);
          this.catalog.hydrateCatalogEntriesFromConfig();
        },
        error: (err: { message?: string }) => {
          this.draft.error.set(err.message ?? $localize`:@@opencode-loadFailed:Failed to load configuration`);
          this.draft.loading.set(false);
        },
      });
  }

  save(): void {
    this.draft.error.set(null);

    if (this.mode() === 'raw') {
      if (!this.rawJson.commitRawToConfig()) {
        return;
      }
    } else if (!this.rawJson.commitOverrides()) {
      return;
    }

    // Ensure allow/deny constraints are present in the overlay before PUT (backend re-checks too).
    this.allowDeny.applyToAll();

    const overlay = this.draft.config();
    const overridesOverlay = this.draft.overrides();
    const heredityError =
      validateOverlayAgainstHeredity(overlay, this.draft.lockedPaths(), this.draft.inheritedAdditive()) ??
      validateOverlayAgainstHeredity(overridesOverlay, this.draft.lockedPaths(), this.draft.inheritedAdditive());

    if (heredityError) {
      this.draft.error.set(heredityError);

      return;
    }

    const secrets = this.buildSecretsPayload();
    const payload = {
      config: overlay,
      overrides: overridesOverlay,
      ...(this.draft.canManageLocks() ? { locks: this.draft.locks() } : {}),
      ...(secrets ? { secrets } : {}),
    };

    this.draft.saving.set(true);
    this.facade
      .save(this.context.target(), payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (dto) => {
          this.applyDto(dto);
          this.draft.saving.set(false);
          this.context.saved(dto);
        },
        error: (err: { message?: string }) => {
          this.draft.error.set(
            this.context.reportFailure(err.message ?? $localize`:@@opencode-saveFailed:Failed to save configuration`),
          );
          this.draft.saving.set(false);
        },
      });
  }

  private currentSnapshot(): string {
    let configValue: JsonObject = this.draft.config();
    let overridesValue: JsonObject = this.draft.overrides();

    try {
      if (this.mode() === 'raw') {
        // JSON shows both together. Saving puts them into the configuration, without overrides.
        configValue = JSON.parse(this.rawJson.rawJson()) as JsonObject;
        overridesValue = {};
      } else {
        overridesValue = JSON.parse(this.rawJson.overridesJson()) as JsonObject;
      }
    } catch {
      return JSON.stringify({
        invalid: this.mode() === 'raw' ? this.rawJson.rawJson() : configValue,
        overrides: this.rawJson.overridesJson(),
        secretDrafts: this.secrets.secretDrafts(),
        clearSecretKeys: [...this.secrets.clearSecretKeys()].sort(),
      });
    }

    return JSON.stringify({
      config: configValue,
      overrides: overridesValue,
      locks: this.draft.locks(),
      secretDrafts: this.secrets.secretDrafts(),
      clearSecretKeys: [...this.secrets.clearSecretKeys()].sort(),
    });
  }

  private captureBaseline(): void {
    this.draft.baselineConfig.set(structuredClone(this.draft.config()));
    this.draft.baselineOverrides.set(structuredClone(this.draft.overrides()));
    this.draft.baselineSnapshot.set(this.currentSnapshot());
  }

  private applyDto(dto: OpencodeConfigDto): void {
    const migrated = migrateConfigV1ToV2((dto.config ?? {}) as JsonObject);
    const migratedOverrides = migrateConfigV1ToV2((dto.overrides ?? {}) as JsonObject);

    this.draft.config.set(migrated);
    this.draft.overrides.set(migratedOverrides);
    this.draft.effective.set(migrateConfigV1ToV2((dto.effective ?? {}) as JsonObject));
    this.rawJson.showDraft();
    this.rawJson.showOverrides();
    this.draft.lockedPaths.set(dto.lockedPaths ?? []);
    this.draft.locks.set(normalizeStoredLocks(dto.locks ?? []));
    this.draft.inheritedAdditive.set(dto.inheritedAdditive ?? []);
    this.secrets.secretKeys.set(dto.secretKeys ?? []);
    this.draft.platformPolicy.set(dto.platformPolicy ?? null);
    this.policy.egressStatus.set(dto.egress ?? null);
    this.runtime.configSyncStatus.set(dto.sync?.syncStatus ?? null);
    this.runtime.syncUnavailableModels.set(dto.sync?.unavailableModels ?? []);
    this.secrets.forgetDrafts();
    this.allowDeny.forgetChanges();
    this.allowDeny.showDefaultModel();
    this.draft.loading.set(false);
    this.rawJson.validateRaw();
    this.rawJson.validateOverrides();
    this.captureBaseline();
    this.allowDeny.disableInherited();
    this.runtime.refreshStatuses();
    this.runtime.pollConfigSyncWhilePending();
  }

  private buildSecretsPayload(): Record<string, string> | null {
    const payload: Record<string, string> = {};
    const providerEnvNames = new Set<string>();

    for (const entry of this.providers.providerEntries()) {
      for (const envKey of this.providers.providerEnvKeys(entry.key)) {
        providerEnvNames.add(envKey);
      }
    }

    const keys = new Set<string>([...NETWORK_KEYS, ...providerEnvNames, ...this.secrets.clearSecretKeys()]);

    for (const key of keys) {
      const value = this.secrets.secretDrafts()[key]?.trim() ?? '';

      if (value) {
        payload[key] = value;
      } else if (this.secrets.clearSecretKeys().has(key)) {
        payload[key] = '';
      }
    }

    return Object.keys(payload).length > 0 ? payload : null;
  }
}
