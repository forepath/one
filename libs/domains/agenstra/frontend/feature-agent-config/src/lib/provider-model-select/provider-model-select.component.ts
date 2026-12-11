import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  formatProviderModelRef,
  getBuiltinProvider,
  modelUnavailableReason,
  parseProviderModelRef,
  type OpencodeBuiltinProvider,
} from '@forepath/agenstra/shared/util-opencode-providers';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

/**
 * Provider + model picker for a `provider/model` field (2026-10-29): the default-model pattern of the config editor
 * (provider select, then the provider's catalog models, or a model id input when the catalog lists none), reusable
 * for the per-entry model fields (commands, agents). Falls back to free text when the catalog is empty or the stored
 * provider isn't in it, so no value is ever lost.
 */
@Component({
  selector: 'agenstra-provider-model-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcFormControlComponent],
  host: { class: 'agenstra-provider-model-select d-block' },
  styleUrl: './provider-model-select.component.scss',
  templateUrl: './provider-model-select.component.html',
})
export class ProviderModelSelectComponent {
  readonly value = input<string>('');
  /** The provider catalog the editor already holds (scoped to the enabled / disabled providers by the caller). */
  readonly providers = input<readonly OpencodeBuiltinProvider[]>([]);
  readonly disabled = input(false);
  readonly inputId = input('agenstraProviderModel');

  readonly valueChange = output<string>();

  readonly providerLabel = $localize`:@@featureAgentConfig-knownModelProviderPlaceholder:Provider`;
  readonly modelLabel = $localize`:@@featureAgentConfig-knownModelPlaceholder:Model`;

  readonly draftProviderId = signal('');
  readonly draftModelId = signal('');

  readonly providerOptions = computed(() => [...this.providers()]);
  /** Models OpenCode never offers (deprecated / alpha) are left out, except the one currently configured. */
  readonly modelOptions = computed(() => {
    const current = this.draftModelId().trim();

    return (getBuiltinProvider([...this.providers()], this.draftProviderId())?.models ?? []).filter(
      (model) => model.id === current || modelUnavailableReason(model) === null,
    );
  });
  readonly usesPicker = computed(() => {
    const catalog = this.providers();

    if (catalog.length === 0) {
      return false;
    }

    const draftId = this.draftProviderId().trim();

    return !draftId || !!getBuiltinProvider([...catalog], draftId);
  });

  constructor() {
    // The stored value drives the drafts (a provider picked without a model yet stays a draft).
    effect(() => {
      const parsed = parseProviderModelRef(this.value() ?? '');

      untracked(() => {
        if (!parsed && this.draftProviderId() && !this.value()) {
          return;
        }

        this.draftProviderId.set(parsed?.providerId ?? (this.value() ? this.value() : ''));
        this.draftModelId.set(parsed?.modelId ?? '');
      });
    });
  }

  onProviderChange(providerId: string): void {
    this.draftProviderId.set(providerId);
    this.draftModelId.set('');
    this.valueChange.emit('');
  }

  onModelChange(modelId: string): void {
    this.draftModelId.set(modelId);
    const provider = this.draftProviderId().trim();
    const model = modelId.trim();

    this.valueChange.emit(provider && model ? formatProviderModelRef(provider, model) : '');
  }
}
