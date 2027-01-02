import { Injectable, inject, signal } from '@angular/core';
import {
  composeLayerOverlay,
  type JsonObject,
  migrateConfigV1ToV2,
  validateOverlayAgainstHeredity,
} from '@forepath/agenstra/shared/util-opencode-config';

import { DraftStore } from './draft.store';

/** The draft and its overrides as JSON. */
@Injectable()
export class RawJsonStore {
  private readonly draft = inject(DraftStore);

  readonly rawJson = signal('{}');
  readonly rawError = signal<string | null>(null);
  readonly overridesJson = signal('{}');
  readonly overridesError = signal<string | null>(null);

  validateRaw(): void {
    try {
      const parsed = JSON.parse(this.rawJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.draft.lockedPaths(), this.draft.inheritedAdditive());

      this.rawError.set(message);
    } catch {
      this.rawError.set($localize`:@@opencode-invalidJson:Invalid JSON`);
    }
  }

  validateOverrides(): void {
    try {
      const parsed = JSON.parse(this.overridesJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.draft.lockedPaths(), this.draft.inheritedAdditive());

      this.overridesError.set(message);

      if (!message) {
        this.draft.overrides.set(migrateConfigV1ToV2(parsed));
      }
    } catch {
      this.overridesError.set($localize`:@@opencode-invalidJson:Invalid JSON`);
    }
  }

  /**
   * Commit Advanced overrides JSON into `overrides`.
   * Returns false when JSON/heredity validation fails.
   */
  commitOverrides(): boolean {
    try {
      const parsed = JSON.parse(this.overridesJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.draft.lockedPaths(), this.draft.inheritedAdditive());

      if (message) {
        this.overridesError.set(message);
        this.draft.error.set(message);

        return false;
      }

      this.draft.overrides.set(migrateConfigV1ToV2(parsed));
      this.overridesError.set(null);

      return true;
    } catch {
      const message = $localize`:@@opencode-invalidJson:Invalid JSON`;

      this.overridesError.set(message);
      this.draft.error.set(message);

      return false;
    }
  }

  /**
   * Absorb Configuration JSON into `config` and clear overrides.
   * Raw view is compose(config, overrides); saving collapses that into structured config.
   */
  commitRawToConfig(): boolean {
    try {
      const parsed = JSON.parse(this.rawJson()) as JsonObject;
      const message = validateOverlayAgainstHeredity(parsed, this.draft.lockedPaths(), this.draft.inheritedAdditive());

      if (message) {
        this.rawError.set(message);
        this.draft.error.set(message);

        return false;
      }

      this.draft.config.set(migrateConfigV1ToV2(parsed));
      this.draft.overrides.set({});
      this.overridesJson.set('{}');
      this.rawError.set(null);
      this.overridesError.set(null);

      return true;
    } catch {
      const message = $localize`:@@opencode-invalidJson:Invalid JSON`;

      this.rawError.set(message);
      this.draft.error.set(message);

      return false;
    }
  }

  /** Shows the draft together with its overrides. */
  showDraft(): void {
    this.rawJson.set(JSON.stringify(composeLayerOverlay(this.draft.config(), this.draft.overrides()), null, 2));
  }

  showOverrides(): void {
    this.overridesJson.set(JSON.stringify(this.draft.overrides(), null, 2));
  }

  changeRaw(value: string): void {
    this.rawJson.set(value);
    this.validateRaw();
  }

  changeOverrides(value: string): void {
    this.overridesJson.set(value);
    this.validateOverrides();
  }
}
