import { Injectable, computed, inject } from '@angular/core';
import {
  filterBuiltinProvidersByAllowDeny,
  formatProviderModelRef,
  getBuiltinProvider,
  modelUnavailableReason,
} from '@forepath/agenstra/shared/util-opencode-providers';

import { AllowDenyStore } from '../configuration-editor/allow-deny.store';
import { CatalogStore } from '../configuration-editor/catalog.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { ValuesStore } from '../configuration-editor/values.store';

/** Choice of the default model. */
@Injectable()
export class DefaultModelStore {
  private readonly catalog = inject(CatalogStore);
  private readonly draft = inject(DraftStore);
  private readonly allowDeny = inject(AllowDenyStore);
  private readonly values = inject(ValuesStore);

  readonly defaultModelProviderOptions = computed(() => {
    const scoped = filterBuiltinProvidersByAllowDeny(
      this.catalog.builtinProvidersCatalog(),
      this.draft.stringListItems('enabled_providers'),
      this.draft.stringListItems('disabled_providers'),
    );
    const draftId = this.allowDeny.draftDefaultModelProviderId().trim();

    if (!draftId || scoped.some((provider) => provider.id === draftId)) {
      return scoped;
    }

    const extra = getBuiltinProvider(this.catalog.builtinProvidersCatalog(), draftId);

    return extra ? [extra, ...scoped] : scoped;
  });

  readonly defaultModelOptions = computed(() => {
    const provider = getBuiltinProvider(
      this.catalog.builtinProvidersCatalog(),
      this.allowDeny.draftDefaultModelProviderId(),
    );
    const current = this.allowDeny.draftDefaultModelId().trim();

    // Keep the configured model selectable even when OpenCode no longer offers it.
    return (provider?.models ?? []).filter((model) => model.id === current || modelUnavailableReason(model) === null);
  });

  readonly defaultModelUsesCatalogSelect = computed(() => this.defaultModelOptions().length > 0);

  readonly defaultModelUsesPicker = computed(() => {
    const catalog = this.catalog.builtinProvidersCatalog();

    if (catalog.length === 0) {
      return false;
    }

    const draftId = this.allowDeny.draftDefaultModelProviderId().trim();

    if (!draftId) {
      return true;
    }

    return !!getBuiltinProvider(catalog, draftId);
  });

  chooseProvider(providerId: string): void {
    if (this.draft.isLocked('/model')) {
      return;
    }

    this.allowDeny.draftDefaultModelProviderId.set(providerId);
    this.allowDeny.draftDefaultModelId.set('');
    this.applyDefaultModelDrafts();
  }

  chooseModel(modelId: string): void {
    if (this.draft.isLocked('/model')) {
      return;
    }

    this.allowDeny.draftDefaultModelId.set(modelId);
    this.applyDefaultModelDrafts();
  }

  changeText(value: string): void {
    if (this.draft.isLocked('/model')) {
      return;
    }

    this.values.setString('model', value);
    this.allowDeny.showDefaultModel();
  }

  private applyDefaultModelDrafts(): void {
    const provider = this.allowDeny.draftDefaultModelProviderId().trim();
    const model = this.allowDeny.draftDefaultModelId().trim();

    if (!provider || !model) {
      this.values.setString('model', '');

      return;
    }

    this.values.setString('model', formatProviderModelRef(provider, model));
  }
}
