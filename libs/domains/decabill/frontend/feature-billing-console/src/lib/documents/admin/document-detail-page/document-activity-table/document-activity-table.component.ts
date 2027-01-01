import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type {
  AdminDocumentEvent,
  AdminDocumentParty,
  AdminDocumentSignatureMethod,
  AdminDocumentSignatureSummary,
  AdminDocumentSignerAuthMethod,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  adminDocumentAuthMethodLabel,
  adminDocumentEventLabel,
  adminDocumentMethodLabel,
  adminDocumentPartyKindLabel,
} from '../../document-labels';

/** One event of the log, with its party, actor, readable details and (signatures) the key fingerprint. */
export interface DocumentActivityRow {
  id: string;
  createdAt: string;
  event: string;
  party: string;
  actor: string;
  details: string;
  fingerprint: string;
}

/** Event log of a document as a data table; signature evidence (method, authentication, key) sits on the "Signed" rows. */
@Component({
  selector: 'framework-document-activity-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcDataTableComponent, FpcEmptyStateComponent, FpcTableCellDirective],
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  templateUrl: './document-activity-table.component.html',
})
export class DocumentActivityTableComponent {
  readonly events = input<readonly AdminDocumentEvent[]>([]);
  readonly signatures = input<readonly AdminDocumentSignatureSummary[]>([]);
  readonly parties = input<readonly AdminDocumentParty[]>([]);
  readonly loading = input(false);
  readonly refresh = output<void>();

  readonly query = signal('');
  readonly tableTitle = $localize`:@@featureDocumentsAdmin-activity:Activity`;
  readonly searchPlaceholder = $localize`:@@featureDocumentsAdmin-searchActivity:Search activity`;
  readonly systemLabel = $localize`:@@featureDocumentsAdmin-actorSystem:System`;
  readonly attemptsLabel = $localize`:@@featureDocumentsAdmin-attempts:Attempts`;

  readonly columns: FpcTableColumn<DocumentActivityRow>[] = [
    {
      id: 'time',
      label: $localize`:@@featureDocumentsAdmin-colTime:Time`,
      value: (row) => row.createdAt,
      width: '11rem',
      priority: 1,
    },
    {
      id: 'event',
      label: $localize`:@@featureDocumentsAdmin-colEvent:Event`,
      value: (row) => row.event,
      required: true,
      priority: 1,
    },
    {
      id: 'party',
      label: $localize`:@@featureDocumentsAdmin-colParty:Party`,
      value: (row) => row.party || '-',
      priority: 1,
    },
    {
      id: 'actor',
      label: $localize`:@@featureDocumentsAdmin-colActor:By`,
      value: (row) => row.actor,
      priority: 2,
    },
    {
      id: 'details',
      label: $localize`:@@featureDocumentsAdmin-colDetails:Details`,
      value: (row) => row.details || '-',
      sortable: false,
      priority: 2,
    },
    {
      id: 'fingerprint',
      label: $localize`:@@featureDocumentsAdmin-keyFingerprint:Key fingerprint`,
      value: (row) => row.fingerprint || '-',
      mono: true,
      sortable: false,
      priority: 3,
    },
  ];

  /** Events, newest first. */
  readonly rows = computed<DocumentActivityRow[]>(() => {
    const parties = this.parties();
    const signatures = this.signatures();

    return [...this.events()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((event) => {
        const party = event.partyId ? parties.find((entry) => entry.id === event.partyId) : undefined;
        const actor = event.actorUserId ? parties.find((entry) => entry.userId === event.actorUserId) : undefined;
        const signatureId = event.details?.['signatureId'];
        const signature =
          event.type === 'signed'
            ? (signatures.find((entry) => entry.id === signatureId) ??
              signatures.find((entry) => entry.partyId === event.partyId))
            : undefined;

        return {
          id: event.id,
          createdAt: event.createdAt,
          event: adminDocumentEventLabel(event.type),
          party: party ? party.name || party.email : '',
          actor: actor
            ? actor.name || actor.email
            : event.actorUserId
              ? adminDocumentPartyKindLabel('employee')
              : this.systemLabel,
          details: this.details(event, signature),
          fingerprint: signature?.keyFingerprint ?? '',
        };
      });
  });

  /** Rows matching the search (event, party, actor, details, fingerprint). */
  readonly filteredRows = computed(() => {
    const term = this.query().trim().toLowerCase();

    if (!term) return this.rows();

    return this.rows().filter((row) =>
      [row.event, row.party, row.actor, row.details, row.fingerprint].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  });

  time(value: string): string {
    return formatBillingDateTime(value);
  }

  /** Readable details: signature method and authentication, reasons, failed code attempts. */
  private details(event: AdminDocumentEvent, signature: AdminDocumentSignatureSummary | undefined): string {
    const details = event.details ?? {};
    const parts: string[] = [];
    const method = (signature?.method ?? details['method']) as AdminDocumentSignatureMethod | undefined;
    const authMethod = (signature?.authMethod ?? details['authMethod']) as AdminDocumentSignerAuthMethod | undefined;

    if (event.type === 'signed' && (method === 'electronic' || method === 'paper')) {
      parts.push(adminDocumentMethodLabel(method));
    }

    if (event.type === 'signed' && authMethod) parts.push(adminDocumentAuthMethodLabel(authMethod));

    if (typeof details['reason'] === 'string' && details['reason'].trim()) parts.push(details['reason'].trim());

    if (typeof details['attempts'] === 'number') parts.push(`${this.attemptsLabel}: ${details['attempts']}`);

    return parts.join(', ');
  }
}
