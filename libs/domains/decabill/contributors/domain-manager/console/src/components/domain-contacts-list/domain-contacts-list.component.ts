import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { COUNTRIES } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { CLIPBOARD, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { copyDomainIdItem, DOMAIN_DELETE_LABEL, DOMAIN_EDIT_LABEL } from '../../labels/domain-manager.labels';
import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';
import type { DomainContact } from '../../types/domain-manager.types';
import { domainContactName } from '../../utils/domain-contacts.utils';
import { DomainContactModalComponent } from '../domain-contact-modal/domain-contact-modal.component';

/** Domain contacts of the signed-in customer, or (read only) of all customers for administrators. */
@Component({
  selector: 'decabill-domain-contacts-list',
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
export class DomainContactsListComponent {
  private readonly facade = inject(DomainManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly clipboard = inject(CLIPBOARD);
  private readonly countries = new Map(inject(COUNTRIES).map(({ code, name }) => [code, name]));

  readonly adminMode = input(false);

  readonly listLabel = $localize`:@@domain-manager-tabContacts:Contacts`;
  readonly searchPlaceholder = $localize`:@@domain-manager-contactsSearch:Search name, email or city`;
  readonly addLabel = $localize`:@@domain-manager-addContact:Add contact`;
  readonly deleteTitle = $localize`:@@domain-manager-deleteContact:Delete contact`;
  readonly deleteLabel = DOMAIN_DELETE_LABEL;
  readonly applyTitle = $localize`:@@domain-manager-applyContact:Send new details to the registrar`;
  readonly applyLabel = $localize`:@@domain-manager-applyContactConfirm:Send`;

  private readonly list = toSignal(this.facade.value$('contacts'), { initialValue: null });
  readonly contacts = computed(() => this.list() ?? []);
  readonly loading = toSignal(this.facade.loading$('contacts'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('contacts'), { initialValue: null });
  readonly busy = toSignal(this.facade.busy$('contacts'), { initialValue: false });
  readonly searchQuery = signal('');

  readonly modalOpen = signal(false);
  readonly editing = signal<DomainContact | null>(null);
  readonly deleteOpen = signal(false);
  readonly deleting = signal<DomainContact | null>(null);

  /** A changed contact that domains use: their registrar gets it only on request. */
  readonly applyOpen = signal(false);
  readonly applying = signal<DomainContact | null>(null);

  readonly columns = computed<FpcTableColumn<DomainContact>[]>(() => [
    {
      id: 'label',
      label: $localize`:@@domain-manager-colName:Name`,
      value: (row) => row.label || domainContactName(row),
      required: true,
    },
    ...(this.adminMode()
      ? [
          {
            id: 'customer',
            label: $localize`:@@domain-manager-colCustomer:Customer`,
            value: (row: DomainContact) => row.ownerEmail ?? '-',
          },
        ]
      : []),
    { id: 'person', label: $localize`:@@domain-manager-colContact:Contact`, value: domainContactName, priority: 1 },
    { id: 'email', label: $localize`:@@domain-manager-email:Email`, value: (row) => row.email, priority: 1 },
    {
      id: 'city',
      label: $localize`:@@domain-manager-city:City`,
      value: (row) => `${row.postalCode} ${row.city}, ${this.countries.get(row.countryCode) ?? row.countryCode}`,
      priority: 2,
    },
    {
      id: 'domains',
      label: $localize`:@@domain-manager-title:Domains`,
      value: (row) => row.domainCount,
      align: 'end',
      priority: 1,
    },
  ]);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.closeView('contacts'));
    effect(() => {
      this.adminMode();
      untracked(() => this.reload());
    });
    this.facade
      .changed$('sendContact')
      .pipe(takeUntilDestroyed())
      .subscribe((failed) => this.onSentToRegistrars(failed));
    this.facade
      .changed$('deleteContact')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.deleteOpen.set(false);
        this.notify.success($localize`:@@domain-manager-contactDeleted:Contact deleted.`);
        this.reload();
      });
    this.facade
      .refused$('contacts')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.notify.error(message));
  }

  readonly rowMenu = (row: DomainContact): FpcMenuItem[] => [
    ...(this.adminMode() ? [] : [{ id: 'edit', label: DOMAIN_EDIT_LABEL, icon: 'pencil' }]),
    copyDomainIdItem(),
    ...(this.adminMode() || row.domainCount > 0
      ? []
      : [{ id: 'delete', label: DOMAIN_DELETE_LABEL, icon: 'trash', danger: true, dividerBefore: true }]),
  ];

  reload(): void {
    this.facade.load({ kind: 'contacts', adminMode: this.adminMode() });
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
    return $localize`:@@domain-manager-applyContactMessage:Send the new details of ${this.applying()?.label ?? ''}:name: to the registrar for all domains that use this contact? The registry may ask the owner to confirm the change.`;
  }

  sendToRegistrars(): void {
    const contactId = this.applying()?.id;

    if (contactId && !this.busy()) this.facade.change({ kind: 'sendContact', contactId });
  }

  onRowAction(row: DomainContact, action: string): void {
    if (action === 'edit') this.edit(row);
    else if (action === 'copy-id') void this.clipboard.copy(row.id);
    else if (action === 'delete') {
      this.deleting.set(row);
      this.deleteOpen.set(true);
    }
  }

  deleteMessage(): string {
    return $localize`:@@domain-manager-deleteContactMessage:Delete the contact ${this.deleting()?.label ?? ''}:name:?`;
  }

  confirmDelete(): void {
    const contactId = this.deleting()?.id;

    if (contactId && !this.busy()) this.facade.change({ kind: 'deleteContact', contactId });
  }

  private onSentToRegistrars(failed: string[]): void {
    this.applyOpen.set(false);

    if (failed.length > 0) {
      this.notify.error(
        $localize`:@@domain-manager-applyContactFailed:The registrar did not accept the new details for: ${failed.join(', ')}:domains:`,
      );
    } else {
      this.notify.success($localize`:@@domain-manager-applyContactDone:New contact details sent to the registrar.`);
    }
  }
}
