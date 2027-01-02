import { Injectable, signal } from '@angular/core';

/** New values of secrets. The values that are set never come from the server. */
@Injectable()
export class SecretsStore {
  readonly secretKeys = signal<string[]>([]);

  /** Draft password values for layer secrets (network + provider credentials). Never prefilled from API. */
  readonly secretDrafts = signal<Record<string, string>>({});

  /** Secret keys marked for removal on save (empty draft while key was previously set). */
  readonly clearSecretKeys = signal<Set<string>>(new Set());
  readonly draftProviderEnvName = signal('');

  /** After loading or saving, nothing is left to be saved. */
  forgetDrafts(): void {
    this.secretDrafts.set({});
    this.clearSecretKeys.set(new Set());
    this.draftProviderEnvName.set('');
  }

  isSecretDirty(key: string): boolean {
    return (this.secretDrafts()[key]?.trim() ?? '') !== '' || this.clearSecretKeys().has(key);
  }

  setSecretDraft(key: string, value: string): void {
    this.secretDrafts.update((current) => ({ ...current, [key]: value }));
    this.clearSecretKeys.update((current) => {
      const next = new Set(current);

      if (value.trim() === '' && this.secretKeys().includes(key)) {
        next.add(key);
      } else {
        next.delete(key);
      }

      return next;
    });
  }

  secretSet(key: string): boolean {
    return this.secretKeys().includes(key);
  }
}
