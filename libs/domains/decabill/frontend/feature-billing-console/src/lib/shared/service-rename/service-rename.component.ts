import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  isSubscriptionItemRemoved,
  isLiveAccessibleSubscriptionStatus,
  resolveServiceAlias,
  ServiceDetailFacade,
  type ProvisioningStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormTextDirective,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcMenuItem,
} from '@forepath/shared/frontend/ui-components';
import { filter, pairwise, withLatestFrom } from 'rxjs';

import { hideBillingModal, showBillingModal } from '../../billing-modal';

export const SERVICE_ALIAS_MAX_LENGTH = 255;

export interface RenamableService {
  subscriptionId: string;
  itemId: string;
  displayName?: string | null;
  defaultName?: string | null;
}

/** Services can be named until they ended: also while they are set up or after a failed setup. */
export function canRenameService(
  item: { provisioningStatus: ProvisioningStatus; hasProviderReference?: boolean; hostname?: string | null },
  subscriptionStatus: string | null | undefined,
): boolean {
  return (
    isLiveAccessibleSubscriptionStatus(subscriptionStatus) &&
    !(item.provisioningStatus === 'active' && isSubscriptionItemRemoved(item, 'active'))
  );
}

/** ⋮ "Rename" (`rename`); `lockedReason` disables it and becomes its tooltip (suspended services, customers only). */
export function renameServiceMenuItem(lockedReason?: string | null): FpcMenuItem {
  return {
    id: 'rename',
    label: $localize`:@@featureServices-rename:Rename`,
    icon: 'pencil',
    ...(lockedReason ? { disabled: true, title: lockedReason } : {}),
  };
}

/** Dialog that sets or removes the alias of a service; open it with `open()`. */
@Component({
  selector: 'framework-service-rename',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormTextDirective,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './service-rename.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceRenameComponent {
  private readonly facade = inject(ServiceDetailFacade);

  protected readonly modalOpen = signal(false);
  protected readonly service = signal<RenamableService | null>(null);
  protected readonly draft = signal('');
  protected readonly submitted = signal(false);
  protected readonly saving = toSignal(this.facade.renaming$, { initialValue: false });
  private readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null });
  /** Only the failure of this dialog's own request. */
  protected readonly error = computed(() => (this.submitted() && !this.saving() ? this.mutationError() : null));
  protected readonly maxLength = SERVICE_ALIAS_MAX_LENGTH;
  private admin = false;

  constructor() {
    this.facade.renaming$
      .pipe(
        pairwise(),
        filter(([before, now]) => before && !now && this.submitted()),
        withLatestFrom(this.facade.mutationError$),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(([, error]) => {
        if (!error) hideBillingModal(this.modalOpen);
      });
  }

  open(service: RenamableService, admin = false): void {
    this.admin = admin;
    this.service.set(service);
    this.draft.set(resolveServiceAlias(service) ?? '');
    this.submitted.set(false);
    showBillingModal(this.modalOpen);
  }

  protected save(): void {
    const service = this.service();

    if (!service || this.saving()) return;

    const alias = this.draft().trim() || null;

    if (alias === resolveServiceAlias(service)) {
      hideBillingModal(this.modalOpen);

      return;
    }

    this.submitted.set(true);
    this.facade.renameDisplayName(service.subscriptionId, service.itemId, alias, this.admin);
  }
}
