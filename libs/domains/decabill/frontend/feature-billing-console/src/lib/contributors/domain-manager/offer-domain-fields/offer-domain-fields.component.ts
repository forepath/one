import { ChangeDetectionStrategy, Component, DestroyRef, Input, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, of } from 'rxjs';

import { DOMAIN_CONFIG } from '../domain-manager.constants';
import type { DomainContact } from '../domain-manager.types';
import { RegisteredDomainsService } from '../registered-domains.service';

/** Domain of an offer line. Offers only register: a transfer needs the transfer code of the customer. */
@Component({
  selector: 'framework-offer-domain-fields',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent],
  templateUrl: './offer-domain-fields.component.html',
})
export class OfferDomainFieldsComponent {
  private static nextId = 0;

  private readonly service = inject(RegisteredDomainsService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly allContacts = signal<DomainContact[]>([]);
  private readonly customer = signal('');

  readonly id = `offerDomain${OfferDomainFieldsComponent.nextId++}`;
  readonly name = signal('');
  readonly owner = signal('');
  readonly contacts = computed(() => this.allContacts().filter(({ userId }) => userId === this.customer()));
  readonly placeholder = 'example.com';

  @Input() set config(config: Record<string, unknown>) {
    const text = (key: string): string => (typeof config[key] === 'string' ? (config[key] as string) : '');

    this.name.set(text(DOMAIN_CONFIG.domain));
    this.owner.set(text(DOMAIN_CONFIG.ownerContactId));
  }

  @Input() set customerUserId(userId: string) {
    this.customer.set(userId);
  }

  @Input() configChange: (config: Record<string, unknown>) => void = () => undefined;

  constructor() {
    this.service
      .contacts(true)
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((contacts) => this.allContacts.set(contacts));
  }

  setOwner(owner: string): void {
    this.owner.set(owner);
    this.emit();
  }

  emit(): void {
    const name = this.name().trim().toLowerCase();

    this.configChange({
      ...(name ? { [DOMAIN_CONFIG.domain]: name } : {}),
      [DOMAIN_CONFIG.action]: 'register',
      ...(this.owner() ? { [DOMAIN_CONFIG.ownerContactId]: this.owner() } : {}),
    });
  }
}
