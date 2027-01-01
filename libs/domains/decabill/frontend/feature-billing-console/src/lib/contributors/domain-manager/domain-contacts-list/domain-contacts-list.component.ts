import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DB_DL_DELETE, DB_DL_EDIT, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { catchError, concatMap, from, map, mergeMap, of, toArray } from 'rxjs';

import { getCountryDisplayName } from '../../../billing-country-options';
import { DomainContactModalComponent } from '../domain-contact-modal/domain-contact-modal.component';
import { domainErrorMessage } from '../domain-manager.errors';
import type { DomainContact } from '../domain-manager.types';
import { RegisteredDomainsService } from '../registered-domains.service';
import { domainContactName } from '../registered-domains.util';

/** Domain contacts of the signed-in customer, or (read only) of all customers for administrators. */
@Component({
  selector: 'framework-domain-contacts-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DomainContactModalComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
  ],
  templateUrl: './domain-contacts-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DomainContactsListComponent implements OnInit {
  private readonly service = inject(RegisteredDomainsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = input(false);

  readonly listLabel = $localize`:@@featureDomains-tabContacts:Contacts`;
  readonly searchPlaceholder = $localize`:@@featureDomains-contactsSearch:Search name, email or city`;
  readonly addLabel = $localize`:@@featureDomains-addContact:Add contact`;
  readonly deleteTitle = $localize`:@@featureDomains-deleteContact:Delete contact`;
  readonly deleteLabel = DB_DL_DELETE;

  readonly contacts = signal<DomainContact[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  searchQuery = '';

  readonly modalOpen = signal(false);
  readonly editing = signal<DomainContact | null>(null);
  readonly deleteOpen = signal(false);
  readonly deleting = signal<DomainContact | null>(null);

  /** A changed contact that domains use: their registrar gets it only on request. */
  readonly applyOpen = signal(false);
  readonly applying = signal<DomainContact | null>(null);
  readonly applyTitle = $localize`:@@featureDomains-applyContact:Send new details to the registrar`;
  readonly applyLabel = $localize`:@@featureDomains-applyContactConfirm:Send`;

  columns: FpcTableColumn<DomainContact>[] = [];

  readonly rowMenu = (row: DomainContact): FpcMenuItem[] => [
    ...(this.adminMode() ? [] : [{ id: 'edit', label: DB_DL_EDIT, icon: 'pencil' }]),
    dbCopyIdItem(),
    ...(this.adminMode() || row.domainCount > 0
      ? []
      : [{ id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true }]),
  ];

  ngOnInit(): void {
    this.columns = [
      {
        id: 'label',
        label: $localize`:@@featureDomains-colName:Name`,
        value: (row) => row.label || domainContactName(row),
        required: true,
      },
      ...(this.adminMode()
        ? [
            {
              id: 'customer',
              label: $localize`:@@featureDomains-colCustomer:Customer`,
              value: (row: DomainContact) => row.ownerEmail ?? '-',
            },
          ]
        : []),
      { id: 'person', label: $localize`:@@featureDomains-colContact:Contact`, value: domainContactName, priority: 1 },
      { id: 'email', label: $localize`:@@featureDomains-email:Email`, value: (row) => row.email, priority: 1 },
      {
        id: 'city',
        label: $localize`:@@featureDomains-city:City`,
        value: (row) => `${row.postalCode} ${row.city}, ${getCountryDisplayName(row.countryCode)}`,
        priority: 2,
      },
      {
        id: 'domains',
        label: $localize`:@@featureDomains-title:Domains`,
        value: (row) => row.domainCount,
        align: 'end',
        priority: 1,
      },
    ];
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service
      .contacts(this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (contacts) => {
          this.contacts.set(contacts);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(domainErrorMessage(error));
        },
      });
  }

  edit(contact: DomainContact | null): void {
    if (this.adminMode()) return;

    this.editing.set(contact);
    this.modalOpen.set(true);
  }

  onSaved(contact: DomainContact): void {
    this.reload();

    if (contact.domainCount > 0) {
      this.applying.set(contact);
      this.applyOpen.set(true);
    }
  }

  applyMessage(): string {
    return $localize`:@@featureDomains-applyContactMessage:Send the new details of ${this.applying()?.label ?? ''}:name: to the registrar for all domains that use this contact? The registry may ask the owner to confirm the change.`;
  }

  confirmApply(): void {
    const contact = this.applying();

    if (!contact || this.busy()) return;

    this.busy.set(true);
    this.service
      .list({ limit: 200 })
      .pipe(
        map(({ items }) =>
          items.filter((domain) => domain.capabilities.contacts && Object.values(domain.contacts).includes(contact.id)),
        ),
        mergeMap((domains) => from(domains)),
        concatMap((domain) =>
          this.service
            .setContacts(domain.id, {
              ownerContactId: domain.contacts.owner ?? contact.id,
              adminContactId: domain.contacts.admin,
              techContactId: domain.contacts.tech,
              billingContactId: domain.contacts.billing,
            })
            .pipe(
              map(() => null),
              catchError(() => of(domain.displayName)),
            ),
        ),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (results) => {
          const failed = results.filter((name): name is string => name !== null);

          this.busy.set(false);
          this.applyOpen.set(false);

          if (failed.length > 0) {
            this.notify.error(
              $localize`:@@featureDomains-applyContactFailed:The registrar did not accept the new details for: ${failed.join(', ')}:domains:`,
            );
          } else {
            this.notify.success(
              $localize`:@@featureDomains-applyContactDone:New contact details sent to the registrar.`,
            );
          }
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(domainErrorMessage(error));
        },
      });
  }

  onRowAction(row: DomainContact, action: string): void {
    if (action === 'edit') this.edit(row);
    else if (action === 'copy-id') fpcCopyText(row.id);
    else if (action === 'delete') {
      this.deleting.set(row);
      this.deleteOpen.set(true);
    }
  }

  deleteMessage(): string {
    return $localize`:@@featureDomains-deleteContactMessage:Delete the contact ${this.deleting()?.label ?? ''}:name:?`;
  }

  confirmDelete(): void {
    const contact = this.deleting();

    if (!contact || this.busy()) return;

    this.busy.set(true);
    this.service
      .deleteContact(contact.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.deleteOpen.set(false);
          this.notify.success($localize`:@@featureDomains-contactDeleted:Contact deleted.`);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.notify.error(domainErrorMessage(error));
        },
      });
  }
}
