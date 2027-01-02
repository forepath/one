import { Injectable, computed, inject, signal } from '@angular/core';
import {
  getBuiltinProvider,
  unavailableModelRefs,
  unusedBuiltinModelsForProvider,
  type OpencodeUnavailableModelReason,
} from '@forepath/agenstra/shared/util-opencode-providers';

import type { ModelChoice, ModelList } from '../../types/editor.types';
import { CatalogStore } from '../configuration-editor/catalog.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { ValuesStore } from '../configuration-editor/values.store';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';

/** Choice of models for the lists of what is allowed and what is not. */
@Injectable()
export class ModelListsStore {
  private readonly draft = inject(DraftStore);
  private readonly values = inject(ValuesStore);
  private readonly catalog = inject(CatalogStore);
  private readonly runtime = inject(McpRuntimeStore);

  /** Allowed models that OpenCode does not offer, from the catalog and from the last synchronization. */
  readonly unavailableAllowModels = computed(() => {
    const models: { ref: string; reason: OpencodeUnavailableModelReason | 'notOffered' }[] = unavailableModelRefs(
      this.catalog.builtinProvidersCatalog(),
      this.draft.stringListItems('model_allow'),
    );
    const known = new Set(models.map(({ ref }) => ref));
    const reported = [...new Set(this.runtime.syncUnavailableModels())].filter((ref) => !known.has(ref));

    return [...models, ...reported.map((ref) => ({ ref, reason: 'notOffered' as const }))];
  });
  private readonly choices: Record<ModelList, ModelChoice> = {
    model_allow: this.createChoice('model_allow'),
    model_deny: this.createChoice('model_deny'),
  };

  choiceFor(list: ModelList): ModelChoice {
    return this.choices[list];
  }

  chooseProvider(list: ModelList, providerId: string): void {
    this.choices[list].providerId.set(providerId);
    this.choices[list].modelId.set('');
  }

  addModel(list: ModelList): void {
    const { providerId, modelId, options } = this.choices[list];

    this.values.appendKnownModelToList(list, providerId(), modelId());
    modelId.set('');

    if (options().length === 0) providerId.set('');
  }

  private createChoice(list: ModelList): ModelChoice {
    const providerId = signal('');

    return {
      providerId,
      modelId: signal(''),
      provider: computed(() => getBuiltinProvider(this.catalog.builtinProvidersCatalog(), providerId())),
      options: computed(() =>
        unusedBuiltinModelsForProvider(
          this.catalog.builtinProvidersCatalog(),
          providerId(),
          this.draft.stringListItems(list),
          list === 'model_allow' ? { offeredOnly: true } : undefined,
        ),
      ),
    };
  }
}
