import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { NetworkIpsFieldsComponent } from '../network-ips-fields/network-ips-fields.component';
import type { NetworkChangeStatus } from '../network-manager.types';
import { allowlistValues, ipsForm, ipsSettings, isAllowlistValid, isIpsFormValid } from '../network-preset-forms.utils';
import { networkErrorMessage } from '../network-presets.labels';
import { NetworkPresetsService, type NetworkServiceRef } from '../network-presets.service';
import type { NetworkIpsState } from '../network-presets.types';

/** IDS / IPS settings of one service. With a preset only the service's own allowlist can be edited. */
@Component({
  selector: 'framework-network-ips-settings-modal',
  standalone: true,
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    NetworkIpsFieldsComponent,
  ],
  templateUrl: './network-ips-settings-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class NetworkIpsSettingsModalComponent {
  private readonly service = inject(NetworkPresetsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly ref = input.required<NetworkServiceRef>();
  readonly state = input.required<NetworkIpsState>();
  /** The outcome of the change on the server. */
  readonly saved = output<NetworkChangeStatus>();

  readonly t = {
    title: $localize`:@@featureNetworkManager-ipsSettings:IDS / IPS settings`,
    settings: $localize`:@@featureNetworkManager-settings:Settings`,
    save: $localize`:@@featureNetworkManager-save:Save`,
  };
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = signal(ipsForm(null));
  readonly unavailable = computed(() =>
    this.state()
      .protections.filter((protection) => protection.available === false)
      .map((protection) => protection.key),
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.form.set(ipsForm(this.state()));
        this.error.set(null);
      });
    });
  }

  presetText(name: string): string {
    return $localize`:@@featureNetworkManager-ipsPresetNote:Mode and protections come from the preset ${name}:preset:. Switch single protections in the list of presets.`;
  }

  canSave(): boolean {
    return this.state().preset ? isAllowlistValid(this.form()) : isIpsFormValid(this.form());
  }

  save(): void {
    if (!this.canSave()) return;

    const settings = this.state().preset ? { allowlist: allowlistValues(this.form()) } : ipsSettings(this.form());

    this.busy.set(true);
    this.error.set(null);
    this.service
      .saveIps(this.ref(), settings)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ status }) => {
          this.busy.set(false);
          this.open.set(false);
          this.saved.emit(status);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(networkErrorMessage(error));
        },
      });
  }
}
