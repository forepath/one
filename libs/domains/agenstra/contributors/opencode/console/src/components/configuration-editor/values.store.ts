import { Injectable, inject } from '@angular/core';
import { formatProviderModelRef } from '@forepath/agenstra/shared/util-opencode-providers';

import { AllowDenyStore } from './allow-deny.store';
import { DraftStore } from './draft.store';

/** Changes single values and lists of the draft. */
@Injectable()
export class ValuesStore {
  private readonly draft = inject(DraftStore);
  private readonly allowDeny = inject(AllowDenyStore);

  setString(path: string, value: string): void {
    if (this.draft.isLocked(`/${path.split('.')[0]}`) || this.draft.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    this.draft.patchPath(path, value.trim() === '' ? undefined : value);
  }

  setBoolean(path: string, value: boolean): void {
    if (this.draft.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    this.draft.patchPath(path, value);
  }

  setNumber(path: string, value: string): void {
    if (this.draft.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    const trimmed = value.trim();

    this.draft.patchPath(path, trimmed === '' ? undefined : Number(trimmed));
  }

  setStringList(path: string, value: string): void {
    if (this.draft.isLocked(`/${path.replace(/\./g, '/')}`)) {
      return;
    }

    const items = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    this.draft.patchPath(path, items.length ? items : undefined);
    this.allowDeny.applyListChange(path);
  }

  appendKnownMcpToList(path: 'mcp_allow' | 'mcp_deny', id: string): void {
    const trimmed = id.trim();

    if (!trimmed || this.draft.isLocked(`/${path}`)) {
      return;
    }

    const existing = this.draft.stringListItems(path);

    if (existing.includes(trimmed)) {
      return;
    }

    this.setStringList(path, [...existing, trimmed].join('\n'));
  }

  appendKnownModelToList(path: 'model_allow' | 'model_deny', providerId: string, modelId: string): void {
    const provider = providerId.trim();
    const model = modelId.trim();

    if (!provider || !model) {
      return;
    }

    if (this.draft.isLocked(`/${path}`)) {
      return;
    }

    const ref = formatProviderModelRef(provider, model);
    const existing = this.draft.stringListItems(path);

    if (existing.includes(ref)) {
      return;
    }

    this.setStringList(path, [...existing, ref].join('\n'));
  }

  appendKnownProviderToList(path: 'enabled_providers' | 'disabled_providers', id: string): void {
    const trimmed = id.trim();

    if (!trimmed || this.draft.isLocked(`/${path}`)) {
      return;
    }

    const existing = this.draft
      .stringListValue(path)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (existing.includes(trimmed)) {
      return;
    }

    this.setStringList(path, [...existing, trimmed].join('\n'));
  }
}
