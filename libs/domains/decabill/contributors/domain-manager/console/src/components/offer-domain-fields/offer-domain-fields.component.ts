import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

import { DOMAIN_CONFIG } from '../../constants/domain-manager.constants';
import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';

/** Domain of an offer line. Offers only register: a transfer needs the transfer code of the customer. */
@Component({
  selector: 'decabill-offer-domain-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent],
  templateUrl: './offer-domain-fields.component.html',
})
export class OfferDomainFieldsComponent {
  private static nextId = 0;

  private readonly facade = inject(DomainManagerFacade);
  /** Stays loaded when the line closes: other lines of the offer use the same contacts. */
  private readonly allContacts = toSignal(this.facade.value$('customerContacts'), { initialValue: null });

  readonly config = input<Record<string, unknown>>({});
  readonly customerUserId = input('');
  readonly configChange = input<(config: Record<string, unknown>) => void>(() => undefined);

  readonly id = `offerDomain${OfferDomainFieldsComponent.nextId++}`;
  readonly name = linkedSignal(() => this.text(DOMAIN_CONFIG.domain));
  readonly owner = linkedSignal(() => this.text(DOMAIN_CONFIG.ownerContactId));
  readonly contacts = computed(() =>
    (this.allContacts() ?? []).filter(({ userId }) => userId === this.customerUserId()),
  );
  readonly placeholder = 'example.com';

  constructor() {
    this.facade.load({ kind: 'customerContacts' }, { silent: true });
  }

  setOwner(owner: string): void {
    this.owner.set(owner);
    this.emit();
  }

  emit(): void {
    const name = this.name().trim().toLowerCase();

    this.configChange()({
      ...(name ? { [DOMAIN_CONFIG.domain]: name } : {}),
      [DOMAIN_CONFIG.action]: 'register',
      ...(this.owner() ? { [DOMAIN_CONFIG.ownerContactId]: this.owner() } : {}),
    });
  }

  private text(key: string): string {
    const value = this.config()[key];

    return typeof value === 'string' ? value : '';
  }
}
