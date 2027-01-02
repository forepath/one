import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { filter } from 'rxjs';

import { DNS_ACCESS_LABELS } from '../../labels/dns-manager.labels';
import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsGrantAccess } from '../../types/dns-zones.types';

/** Assigns a domain to one of the services that have the DNS add-on. The list of services closes it afterwards. */
@Component({
  selector: 'decabill-dns-assign-domain-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './dns-assign-domain-dialog.component.html',
})
export class DnsAssignDomainDialogComponent {
  private readonly facade = inject(DnsManagerFacade);

  readonly open = model(false);
  readonly domainId = input.required<string>();
  readonly adminMode = input(false);

  readonly title = $localize`:@@dns-manager-assignService:Assign to a service`;
  readonly accessLabels = DNS_ACCESS_LABELS;
  private readonly loaded = toSignal(this.facade.value$('assignable'), { initialValue: null });
  private readonly loadError = toSignal(this.facade.error$('assignable'), { initialValue: null });
  private readonly assignError = signal<string | null>(null);
  readonly assignable = computed(() => this.loaded() ?? []);
  readonly loading = toSignal(this.facade.loading$('assignable'), { initialValue: false });
  readonly busy = toSignal(this.facade.busy$('domains'), { initialValue: false });
  readonly error = computed(() => this.assignError() ?? this.loadError());
  readonly itemId = signal('');
  readonly access = signal<DnsGrantAccess>('write');

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.start());
    });
    this.facade
      .loaded$('assignable')
      .pipe(takeUntilDestroyed())
      .subscribe((services) => this.itemId.set(services[0]?.itemId ?? ''));
    this.facade
      .refused$('domains')
      .pipe(
        takeUntilDestroyed(),
        filter(({ kind }) => kind === 'assignDomain'),
      )
      .subscribe(({ message }) => this.assignError.set(message));
  }

  submit(): void {
    const target = this.assignable().find((service) => service.itemId === this.itemId());

    if (!target || this.busy()) return;

    this.facade.change({
      kind: 'assignDomain',
      domainId: this.domainId(),
      service: {
        subscriptionId: target.subscriptionId,
        itemId: target.itemId,
        ...(this.adminMode() ? { access: this.access() } : {}),
      },
      adminMode: this.adminMode(),
    });
  }

  private start(): void {
    this.itemId.set('');
    this.access.set('write');
    this.assignError.set(null);
    this.facade.load({ kind: 'assignable', domainId: this.domainId(), adminMode: this.adminMode() }, { reset: true });
  }
}
