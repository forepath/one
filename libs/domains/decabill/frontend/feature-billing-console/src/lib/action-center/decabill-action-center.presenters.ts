import type { ActionCenterItem } from '@forepath/shared/frontend/data-access-action-center';
import {
  paramText,
  type ActionCenterFormat,
  type ActionCenterLink,
  type ActionCenterPresenter,
  type ActionCenterPresenterSet,
} from '@forepath/shared/frontend/feature-action-center';

import { cloudVerificationErrorLabel } from '../cloud-accounts/cloud-accounts.util';
import { dnsVerificationErrorLabel } from '../cloud-accounts/dns-accounts.util';

/** Comma-joined non-empty parts (meta lines). */
function joinParts(...parts: Array<string | null | undefined>): string | null {
  const present = parts.filter((part): part is string => !!part && part.trim().length > 0);

  return present.length > 0 ? present.join(', ') : null;
}

function money(item: ActionCenterItem, format: ActionCenterFormat, key = 'totalGross'): string {
  return paramText(item.params, key)
    ? format.money(paramText(item.params, key), paramText(item.params, 'currency'))
    : '';
}

const link = (commands: readonly unknown[], queryParams?: ActionCenterLink['queryParams']): ActionCenterLink => ({
  commands,
  queryParams,
});
const INVOICES = ['/administration/billing'];
const OFFERS = ['/administration/offers'];
const SETTINGS = ['/administration/settings'];
const ACCOUNTING = ['/administration/accounting'];
const DUNNING_PROPOSALS = ['/administration/dunning', 'proposals'];
const DUNNING_CASES = ['/administration/dunning', 'cases'];
const DUNNING_COLLECTION = ['/administration/dunning', 'collection'];
const VEHICLES = '/administration/vehicles';
const ARTICLE_ORDERS = ['/administration/article-orders'];
const DOCUMENTS = ['/administration/documents'];
/** Detail page of a signable document. */
const documentLink = (item: ActionCenterItem) =>
  paramText(item.params, 'documentId') ? link([...DOCUMENTS, paramText(item.params, 'documentId')]) : link(DOCUMENTS);
const documentItem: Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta' | 'itemLink'> = {
  itemTitle: (item) => paramText(item.params, 'number'),
  itemMeta: (item) => paramText(item.params, 'title') || null,
  itemLink: documentLink,
};
/** Search a customer invoice by number on the billing page. */
const invoiceLink = (item: ActionCenterItem) =>
  paramText(item.params, 'number') ? link(INVOICES, { 'inv-q': paramText(item.params, 'number') }) : link(INVOICES);
/** Search a supplier invoice by number in the supplier perspective. */
const payableLink = (item: ActionCenterItem) =>
  link(INVOICES, {
    perspective: 'supplier',
    ...(paramText(item.params, 'number') ? { 'sinv-q': paramText(item.params, 'number') } : {}),
  });
const offerLink = (item: ActionCenterItem) =>
  paramText(item.params, 'number') ? link(OFFERS, { 'off-q': paramText(item.params, 'number') }) : link(OFFERS);
const DOMAINS = '/administration/extensions/registered-domains';
const domainItem: Pick<ActionCenterPresenter, 'link' | 'itemTitle' | 'itemMeta' | 'itemLink'> = {
  link: () => link([DOMAINS]),
  itemTitle: (item) => paramText(item.params, 'label'),
  itemMeta: (item) => joinParts(paramText(item.params, 'number'), paramText(item.params, 'customer')),
  itemLink: (item) => link([DOMAINS, item.id]),
};
const REGISTRAR_NAMES: Record<string, string> = {
  opensrs: 'OpenSRS',
  dynadot: 'Dynadot',
  resellerinterface: 'ResellerInterface',
  'cloudflare-registrar': 'Cloudflare Registrar',
};
const registrarItem: Pick<ActionCenterPresenter, 'link' | 'itemTitle' | 'itemMeta' | 'itemLink'> = {
  link: () => link(SETTINGS),
  itemTitle: (item) => {
    const id = paramText(item.params, 'providerId');

    return REGISTRAR_NAMES[id] ?? id;
  },
  itemMeta: (item) => cloudVerificationErrorLabel(paramText(item.params, 'error')),
  itemLink: () => link(SETTINGS),
};
const invoiceItem: Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta' | 'itemLink'> = {
  itemTitle: (item) => paramText(item.params, 'number'),
  itemMeta: (item, format) => joinParts(paramText(item.params, 'customer'), money(item, format)),
  itemLink: invoiceLink,
};
const offerItem: Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta' | 'itemLink'> = {
  itemTitle: (item) => paramText(item.params, 'number'),
  itemMeta: (item, format) => joinParts(paramText(item.params, 'customer'), money(item, format)),
  itemLink: offerLink,
};
const subscriptionItem: Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta'> = {
  itemTitle: (item) =>
    joinParts(paramText(item.params, 'number'), paramText(item.params, 'label')) ?? paramText(item.params, 'customer'),
  itemMeta: (item) => joinParts(paramText(item.params, 'customer'), paramText(item.params, 'error')),
};
const bankItem: Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta'> = {
  itemTitle: (item, format) =>
    joinParts(
      format.money(paramText(item.params, 'amount'), paramText(item.params, 'currency')),
      paramText(item.params, 'counterparty'),
    ) ?? '',
  itemMeta: (item, format) =>
    joinParts(format.date(paramText(item.params, 'bookingDate')), paramText(item.params, 'remittance')),
};
/** Tab of the admin service detail page of a service item (`subscriptionId` + `itemId` params). */
const serviceTabLink = (item: ActionCenterItem, tab: string) =>
  paramText(item.params, 'subscriptionId') && paramText(item.params, 'itemId')
    ? link([
        '/administration/subscriptions',
        paramText(item.params, 'subscriptionId'),
        'services',
        paramText(item.params, 'itemId'),
        tab,
      ])
    : link(['/administration/subscriptions']);
/** Ended services have no service page: the list, searched for the subscription. */
const endedSubscriptionLink = (item: ActionCenterItem): ActionCenterLink =>
  link(['/administration/subscriptions'], { 'sub-q': paramText(item.params, 'number') || undefined });
/** Service items of the host management add-ons (label, subscription number, customer). */
const serviceItem = (
  tab: string,
): Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta' | 'itemLink'> & { link: () => ActionCenterLink } => ({
  link: () => link(['/administration/subscriptions']),
  itemTitle: (item) =>
    paramText(item.params, 'label') || paramText(item.params, 'number') || paramText(item.params, 'customer'),
  itemMeta: (item) => joinParts(paramText(item.params, 'number'), paramText(item.params, 'customer')),
  itemLink: (item) => serviceTabLink(item, tab),
});
/** Invoice search link by an explicit param (dunning items carry the invoice number as `invoiceNumber`). */
const invoiceNumberLink = (item: ActionCenterItem, key: string) =>
  paramText(item.params, key) ? link(INVOICES, { 'inv-q': paramText(item.params, key) }) : link(INVOICES);
/** Collection case on the Dunning page: the list searched by case number, the case detail opened. */
const collectionCaseLink = (item: ActionCenterItem) =>
  link(DUNNING_COLLECTION, {
    ...(paramText(item.params, 'number') ? { 'col-q': paramText(item.params, 'number') } : {}),
    ...(paramText(item.params, 'caseId') ? { case: paramText(item.params, 'caseId') } : {}),
  });
/** A dunning list of the Dunning page searched by invoice number (`prop-q` proposals, `case-q` cases). */
const dunningListLink = (commands: readonly unknown[], key: 'prop-q' | 'case-q') => (item: ActionCenterItem) =>
  paramText(item.params, 'number') ? link(commands, { [key]: paramText(item.params, 'number') }) : link(commands);
const dunningCaseItem: Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta'> = {
  itemTitle: (item) => paramText(item.params, 'number') || paramText(item.params, 'customer'),
  itemMeta: (item, format) => joinParts(paramText(item.params, 'customer'), money(item, format, 'balanceDue')),
};

/** Licence check results other than `valid` (the check is due anyway). */
function licenceResultLabel(result: string): string | null {
  switch (result) {
    case 'invalid':
      return $localize`:@@featureBillingActionCenter-licenceResultInvalid:Licence invalid`;
    case 'expired':
      return $localize`:@@featureBillingActionCenter-licenceResultExpired:Licence expired`;
    case 'suspended':
      return $localize`:@@featureBillingActionCenter-licenceResultSuspended:Licence suspended`;
    default:
      return null;
  }
}

function accidentStatusLabel(status: string): string | null {
  switch (status) {
    case 'reported':
      return $localize`:@@featureBillingActionCenter-accidentReported:Reported`;
    case 'claim_filed':
      return $localize`:@@featureBillingActionCenter-accidentClaimFiled:Claim filed`;
    case 'in_repair':
      return $localize`:@@featureBillingActionCenter-accidentInRepair:In repair`;
    case 'settled':
      return $localize`:@@featureBillingActionCenter-accidentSettled:Settled`;
    default:
      return status || null;
  }
}

/** Maintenance item: licence plate as title, the task and when / at which odometer reading it is due as meta. */
const maintenanceItem: Pick<ActionCenterPresenter, 'itemTitle' | 'itemMeta' | 'itemLink'> = {
  itemTitle: (item) => paramText(item.params, 'licensePlate'),
  itemMeta: (item, format) =>
    joinParts(
      paramText(item.params, 'title') || paramText(item.params, 'kind'),
      paramText(item.params, 'dueOn')
        ? $localize`:@@featureBillingActionCenter-maintenanceDueOn:due ${format.date(paramText(item.params, 'dueOn'))}:date:`
        : null,
      paramText(item.params, 'dueKm')
        ? $localize`:@@featureBillingActionCenter-maintenanceDueKm:due at ${paramText(item.params, 'dueKm')}:km: km`
        : null,
    ),
  itemLink: (item) => link([VEHICLES, 'maintenance'], { vehicleId: paramText(item.params, 'vehicleId') || undefined }),
};

/** Presenters of the Decabill item types (see `DECABILL_ACTION_TYPES` in the billing manager). */
export function decabillActionCenterPresenters(): ActionCenterPresenterSet {
  const setUp = $localize`:@@featureActionCenter-setUp:Set up`;

  return {
    categories: {
      receivables: $localize`:@@featureBillingActionCenter-categoryReceivables:Receivables`,
      offers: $localize`:@@featureBillingActionCenter-categoryOffers:Offers`,
      payables: $localize`:@@featureBillingActionCenter-categoryPayables:Payables`,
      customers: $localize`:@@featureBillingActionCenter-categoryCustomers:Customers`,
      subscriptions: $localize`:@@featureBillingActionCenter-categorySubscriptions:Subscriptions`,
      inventory: $localize`:@@featureBillingActionCenter-categoryInventory:Inventory`,
      accounting: $localize`:@@featureBillingActionCenter-categoryAccounting:Accounting`,
      fleet: $localize`:@@featureBillingActionCenter-categoryFleet:Fleet`,
      employees: $localize`:@@featureBillingActionCenter-categoryEmployees:Employees`,
      documents: $localize`:@@featureBillingActionCenter-categoryDocuments:Documents`,
    },
    types: {
      // --- setup ---------------------------------------------------------------------------------------------------
      'decabill.setup.issuer': {
        icon: 'building-gear',
        title: $localize`:@@featureBillingActionCenter-setupIssuerTitle:Complete your company details`,
        description: $localize`:@@featureBillingActionCenter-setupIssuerDescription:Name, VAT ID and address are printed on every invoice; documents cannot be issued without them.`,
        link: () => link(SETTINGS),
        actionLabel: setUp,
      },
      'decabill.setup.issuer_details': {
        icon: 'bank',
        title: $localize`:@@featureBillingActionCenter-setupIssuerDetailsTitle:Add payment and contact details`,
        description: $localize`:@@featureBillingActionCenter-setupIssuerDetailsDescription:Email, IBAN and BIC tell customers how to reach and pay you.`,
        link: () => link(SETTINGS),
        actionLabel: setUp,
      },
      'decabill.setup.accounting': {
        icon: 'journal-bookmark',
        title: $localize`:@@featureBillingActionCenter-setupAccountingTitle:Finish the accounting setup`,
        description: (group) =>
          $localize`:@@featureBillingActionCenter-setupAccountingDescription:Accounting is switched on but cannot start yet. Missing: ${paramText(group.params, 'missing')}:missing:`,
        link: () => link(SETTINGS),
        actionLabel: setUp,
      },
      'decabill.setup.accounting_currency': {
        icon: 'currency-exchange',
        title: $localize`:@@featureBillingActionCenter-setupAccountingCurrencyTitle:Use one ledger currency for the shared books`,
        description: (group) =>
          $localize`:@@featureBillingActionCenter-setupAccountingCurrencyDescription:Tenants sharing the books use different ledger currencies (${paramText(group.params, 'currencies')}:currencies:). Postings are paused until the ledger currency is the same for all of them.`,
        link: () => link(SETTINGS),
        actionLabel: setUp,
      },
      'decabill.setup.datev': {
        icon: 'file-earmark-spreadsheet',
        title: $localize`:@@featureBillingActionCenter-setupDatevTitle:Configure the DATEV export`,
        description: $localize`:@@featureBillingActionCenter-setupDatevDescription:DATEV exports are enabled, but the consultant and client numbers are missing. Configure them or switch the export off.`,
        link: () => link(SETTINGS),
        actionLabel: setUp,
      },
      'decabill.setup.first_customer': {
        icon: 'person-plus',
        title: $localize`:@@featureBillingActionCenter-setupFirstCustomerTitle:Add your first customer`,
        description: $localize`:@@featureBillingActionCenter-setupFirstCustomerDescription:Create a customer profile to send offers and invoices.`,
        link: () => link(['/administration/customer-profiles']),
        actionLabel: $localize`:@@featureBillingActionCenter-setupFirstCustomerAction:Add customer`,
      },
      // --- receivables ---------------------------------------------------------------------------------------------
      'decabill.invoices.unsent': {
        icon: 'send',
        title: $localize`:@@featureBillingActionCenter-invoicesUnsentTitle:Invoices not sent yet`,
        description: $localize`:@@featureBillingActionCenter-invoicesUnsentDescription:Issued without notifying the customer. Send them when ready.`,
        link: () => link(INVOICES),
        ...invoiceItem,
      },
      'decabill.invoices.credit_note_unsent': {
        icon: 'receipt-cutoff',
        title: $localize`:@@featureBillingActionCenter-creditNotesUnsentTitle:Credit notes not sent yet`,
        description: $localize`:@@featureBillingActionCenter-creditNotesUnsentDescription:Voided invoices whose credit note the customer has not received.`,
        link: () => link(INVOICES),
        ...invoiceItem,
      },
      'decabill.invoices.draft': {
        icon: 'file-earmark-text',
        title: $localize`:@@featureBillingActionCenter-invoicesDraftTitle:Draft invoices`,
        description: $localize`:@@featureBillingActionCenter-invoicesDraftDescription:Review and issue or discard them.`,
        link: () => link(INVOICES),
        ...invoiceItem,
        itemTitle: (item) => paramText(item.params, 'number') || paramText(item.params, 'customer'),
      },
      'decabill.invoices.overdue': {
        icon: 'alarm',
        title: $localize`:@@featureBillingActionCenter-invoicesOverdueTitle:Overdue invoices`,
        description: $localize`:@@featureBillingActionCenter-invoicesOverdueDescription:Payment is past due. Remind the customer or record the payment.`,
        link: () => link(INVOICES),
        ...invoiceItem,
        itemMeta: (item, format) =>
          joinParts(
            paramText(item.params, 'customer'),
            money(item, format, 'balanceDue'),
            paramText(item.params, 'dueDate')
              ? $localize`:@@featureBillingActionCenter-dueSince:due ${format.date(paramText(item.params, 'dueDate'))}:date:`
              : null,
          ),
      },
      'decabill.invoices.auto_payment_exhausted': {
        icon: 'credit-card-2-back',
        title: $localize`:@@featureBillingActionCenter-autoPaymentTitle:Automatic payment failed`,
        description: $localize`:@@featureBillingActionCenter-autoPaymentDescription:All automatic collection attempts failed. Contact the customer or collect manually.`,
        link: () => link(INVOICES),
        ...invoiceItem,
      },
      // --- offers ----------------------------------------------------------------------------------------------------
      'decabill.offers.draft': {
        icon: 'file-earmark-plus',
        title: $localize`:@@featureBillingActionCenter-offersDraftTitle:Draft offers`,
        description: $localize`:@@featureBillingActionCenter-offersDraftDescription:Finish and finalize them so customers can accept.`,
        link: () => link(OFFERS),
        ...offerItem,
        itemTitle: (item) => paramText(item.params, 'number') || paramText(item.params, 'customer'),
      },
      'decabill.offers.unsent': {
        icon: 'send',
        title: $localize`:@@featureBillingActionCenter-offersUnsentTitle:Offers not sent yet`,
        description: $localize`:@@featureBillingActionCenter-offersUnsentDescription:Finalized without notifying the customer. Send them before they expire.`,
        link: () => link(OFFERS),
        ...offerItem,
      },
      'decabill.offers.expiring': {
        icon: 'hourglass-split',
        title: $localize`:@@featureBillingActionCenter-offersExpiringTitle:Offers expiring soon`,
        description: $localize`:@@featureBillingActionCenter-offersExpiringDescription:Open offers expire within a week. Follow up with the customer.`,
        link: () => link(OFFERS),
        ...offerItem,
        itemMeta: (item, format) =>
          joinParts(
            paramText(item.params, 'customer'),
            paramText(item.params, 'dueDate')
              ? $localize`:@@featureBillingActionCenter-expiresOn:expires ${format.date(paramText(item.params, 'dueDate'))}:date:`
              : null,
          ),
      },
      'decabill.documents.awaiting_signature': {
        icon: 'pen',
        title: $localize`:@@featureBillingActionCenter-documentsAwaitingSignatureTitle:Documents awaiting your signature`,
        description: $localize`:@@featureBillingActionCenter-documentsAwaitingSignatureDescription:You were invited to sign these documents.`,
        link: () => link(DOCUMENTS),
        ...documentItem,
        itemLink: (item) =>
          paramText(item.params, 'documentId')
            ? link([...DOCUMENTS, paramText(item.params, 'documentId'), 'sign'])
            : link(DOCUMENTS),
      },
      'decabill.documents.expiring': {
        icon: 'hourglass-split',
        title: $localize`:@@featureBillingActionCenter-documentsExpiringTitle:Documents expiring soon`,
        description: $localize`:@@featureBillingActionCenter-documentsExpiringDescription:Documents sent for signature expire within three days. Remind the signers or extend the deadline.`,
        link: () => link(DOCUMENTS),
        ...documentItem,
        itemMeta: (item, format) =>
          joinParts(
            paramText(item.params, 'title'),
            paramText(item.params, 'expiresAt')
              ? $localize`:@@featureBillingActionCenter-expiresOn:expires ${format.date(paramText(item.params, 'expiresAt'))}:date:`
              : null,
          ),
      },
      'decabill.documents.declined': {
        icon: 'x-octagon',
        title: $localize`:@@featureBillingActionCenter-documentsDeclinedTitle:Documents declined`,
        description: $localize`:@@featureBillingActionCenter-documentsDeclinedDescription:A signer declined these documents in the last two weeks. Review the reason and create a new document if needed.`,
        link: () => link(DOCUMENTS),
        ...documentItem,
      },
      'decabill.offers.fulfillment_failed': {
        icon: 'exclamation-octagon',
        title: $localize`:@@featureBillingActionCenter-fulfillmentFailedTitle:Accepted offers not fulfilled`,
        description: $localize`:@@featureBillingActionCenter-fulfillmentFailedDescription:Positions of accepted offers could not be fulfilled automatically.`,
        link: () => link(OFFERS),
        itemTitle: (item) => joinParts(paramText(item.params, 'number'), paramText(item.params, 'description')) ?? '',
        itemMeta: (item) => paramText(item.params, 'customer') || null,
        itemLink: offerLink,
      },
      // --- payables ----------------------------------------------------------------------------------------------------
      'decabill.payables.draft': {
        icon: 'file-earmark-arrow-down',
        title: $localize`:@@featureBillingActionCenter-payablesDraftTitle:Draft supplier invoices`,
        description: $localize`:@@featureBillingActionCenter-payablesDraftDescription:Complete and record them so they are paid and booked.`,
        link: () => link(INVOICES, { perspective: 'supplier' }),
        itemTitle: (item) => paramText(item.params, 'number') || paramText(item.params, 'supplier'),
        itemMeta: (item, format) => joinParts(paramText(item.params, 'supplier'), money(item, format)),
        itemLink: payableLink,
      },
      'decabill.payables.due': {
        icon: 'cash-coin',
        title: $localize`:@@featureBillingActionCenter-payablesDueTitle:Supplier invoices to pay`,
        description: $localize`:@@featureBillingActionCenter-payablesDueDescription:Due within three days or already overdue.`,
        link: () => link(INVOICES, { perspective: 'supplier' }),
        itemTitle: (item) => paramText(item.params, 'number') || paramText(item.params, 'supplier'),
        itemMeta: (item, format) =>
          joinParts(
            paramText(item.params, 'supplier'),
            money(item, format, 'balanceDue'),
            paramText(item.params, 'dueDate')
              ? item.params['overdue'] === true
                ? $localize`:@@featureBillingActionCenter-overdueSince:overdue since ${format.date(paramText(item.params, 'dueDate'))}:date:`
                : $localize`:@@featureBillingActionCenter-dueOn:due ${format.date(paramText(item.params, 'dueDate'))}:date:`
              : null,
          ),
        itemLink: payableLink,
      },
      'decabill.payables.missing_document': {
        icon: 'paperclip',
        title: $localize`:@@featureBillingActionCenter-payablesMissingDocumentTitle:Receipts missing`,
        description: $localize`:@@featureBillingActionCenter-payablesMissingDocumentDescription:Supplier invoices without the original document. Upload it for your records.`,
        link: () => link(INVOICES, { perspective: 'supplier' }),
        itemTitle: (item) => paramText(item.params, 'number') || paramText(item.params, 'supplier'),
        itemMeta: (item, format) => joinParts(paramText(item.params, 'supplier'), money(item, format)),
        itemLink: payableLink,
      },
      // --- customers / suppliers -----------------------------------------------------------------------------------
      'decabill.customers.incomplete': {
        icon: 'person-exclamation',
        title: $localize`:@@featureBillingActionCenter-customersIncompleteTitle:Incomplete billing profiles`,
        description: $localize`:@@featureBillingActionCenter-customersIncompleteDescription:Customers with business but missing name, email or address. Invoices and automatic payments wait for them.`,
        link: () => link(['/administration/customer-profiles']),
        itemTitle: (item) => paramText(item.params, 'name') || paramText(item.params, 'number'),
        itemMeta: (item) => paramText(item.params, 'number') || null,
        itemLink: (item) =>
          link(['/administration/customer-profiles'], {
            q: paramText(item.params, 'number') || paramText(item.params, 'name') || undefined,
          }),
      },
      'decabill.customers.vat_invalid': {
        icon: 'patch-exclamation',
        title: $localize`:@@featureBillingActionCenter-vatInvalidTitle:Invalid VAT IDs`,
        description: $localize`:@@featureBillingActionCenter-vatInvalidDescription:The VAT ID check failed. Correct it to apply the right tax treatment.`,
        link: () => link(['/administration/customer-profiles']),
        itemTitle: (item) => paramText(item.params, 'name') || paramText(item.params, 'number'),
        itemMeta: (item) => joinParts(paramText(item.params, 'vatId'), paramText(item.params, 'number')),
        itemLink: (item) =>
          link(
            [
              item.params['kind'] === 'supplier'
                ? '/administration/supplier-profiles'
                : '/administration/customer-profiles',
            ],
            { q: paramText(item.params, 'number') || undefined },
          ),
      },
      'decabill.employees.incomplete': {
        icon: 'person-vcard',
        title: $localize`:@@featureBillingActionCenter-employeesIncompleteTitle:Incomplete employee profiles`,
        description: $localize`:@@featureBillingActionCenter-employeesIncompleteDescription:Admins and managers without an employee profile, or with name, email or address missing.`,
        link: () => link(['/administration/employee-profiles']),
        itemTitle: (item) => paramText(item.params, 'name') || paramText(item.params, 'email'),
        itemMeta: (item) =>
          item.params['missing'] === true
            ? $localize`:@@featureBillingActionCenter-employeesNoProfile:No employee profile yet`
            : paramText(item.params, 'number') || null,
        itemLink: (item) =>
          link(['/administration/employee-profiles'], {
            q:
              item.params['missing'] === true
                ? undefined
                : paramText(item.params, 'number') || paramText(item.params, 'email') || undefined,
          }),
      },
      'decabill.suppliers.incomplete': {
        icon: 'truck',
        title: $localize`:@@featureBillingActionCenter-suppliersIncompleteTitle:Incomplete supplier profiles`,
        description: $localize`:@@featureBillingActionCenter-suppliersIncompleteDescription:Name or address is missing; DATEV creditor data and documents need them.`,
        link: () => link(['/administration/supplier-profiles']),
        itemTitle: (item) => paramText(item.params, 'name') || paramText(item.params, 'number'),
        itemMeta: (item) => paramText(item.params, 'number') || null,
        itemLink: (item) =>
          link(['/administration/supplier-profiles'], { q: paramText(item.params, 'number') || undefined }),
      },
      // --- dunning and collection ---------------------------------------------------------------------------------------
      'decabill.dunning.due': {
        icon: 'envelope-exclamation',
        title: $localize`:@@featureBillingActionCenter-dunningDueTitle:Dunning notices to release`,
        description: $localize`:@@featureBillingActionCenter-dunningDueDescription:Overdue invoices whose next payment reminder or dunning notice is due. Review and release them on the Dunning page.`,
        link: () => link(DUNNING_PROPOSALS),
        actionLabel: $localize`:@@featureBillingActionCenter-dunningDueAction:Review proposals`,
        ...dunningCaseItem,
        itemLink: dunningListLink(DUNNING_PROPOSALS, 'prop-q'),
      },
      'decabill.dunning.ready_for_collection': {
        icon: 'briefcase',
        title: $localize`:@@featureBillingActionCenter-dunningReadyForCollectionTitle:Ready for collection`,
        description: $localize`:@@featureBillingActionCenter-dunningReadyForCollectionDescription:The deadline of the last dunning notice has passed. Hand these invoices over to collection or pause their dunning.`,
        link: () => link(DUNNING_CASES),
        ...dunningCaseItem,
        itemLink: dunningListLink(DUNNING_CASES, 'case-q'),
      },
      'decabill.dunning.notices_unsent': {
        icon: 'envelope-slash',
        title: $localize`:@@featureBillingActionCenter-dunningNoticesUnsentTitle:Dunning notices not sent yet`,
        description: $localize`:@@featureBillingActionCenter-dunningNoticesUnsentDescription:Issued without sending. Email them, send them as letters or mark them as sent.`,
        link: () => link(DUNNING_CASES),
        itemTitle: (item) => paramText(item.params, 'number'),
        itemMeta: (item) => joinParts(paramText(item.params, 'levelName'), paramText(item.params, 'invoiceNumber')),
        itemLink: (item) => invoiceNumberLink(item, 'invoiceNumber'),
      },
      'decabill.collection.failed': {
        icon: 'exclamation-octagon',
        title: $localize`:@@featureBillingActionCenter-collectionFailedTitle:Collection handovers failed`,
        description: $localize`:@@featureBillingActionCenter-collectionFailedDescription:The collection provider could not take these cases. Retry the submission or close the case.`,
        link: () => link(DUNNING_COLLECTION),
        itemTitle: (item) => paramText(item.params, 'number'),
        itemMeta: (item) => paramText(item.params, 'reason') || null,
        itemLink: collectionCaseLink,
      },
      'decabill.collection.settled': {
        icon: 'check2-square',
        title: $localize`:@@featureBillingActionCenter-collectionSettledTitle:Collection cases to close`,
        description: $localize`:@@featureBillingActionCenter-collectionSettledDescription:The invoice was settled outside the agency (for example paid directly). Inform the agency and close the case.`,
        link: () => link(DUNNING_COLLECTION),
        itemTitle: (item) => paramText(item.params, 'number'),
        itemMeta: (item) => paramText(item.params, 'invoiceNumber') || null,
        itemLink: collectionCaseLink,
      },
      // --- subscriptions ------------------------------------------------------------------------------------------------
      'decabill.subscriptions.provisioning_failed': {
        icon: 'hdd-network',
        title: $localize`:@@featureBillingActionCenter-provisioningFailedTitle:Provisioning failed`,
        description: $localize`:@@featureBillingActionCenter-provisioningFailedDescription:Servers of active subscriptions could not be created.`,
        link: () => link(['/administration/subscriptions']),
        ...subscriptionItem,
        itemLink: (item) =>
          paramText(item.params, 'subscriptionId')
            ? link([
                '/administration/subscriptions',
                paramText(item.params, 'subscriptionId'),
                'services',
                item.id,
                'details',
              ])
            : link(['/administration/subscriptions']),
      },
      'decabill.subscriptions.customer_cloud_account_invalid': {
        icon: 'cloud-slash',
        title: $localize`:@@featureBillingActionCenter-customerCloudAccountInvalidTitle:Customer cloud accounts invalid`,
        description: $localize`:@@featureBillingActionCenter-customerCloudAccountInvalidDescription:Services run in customer cloud accounts whose credentials the provider rejects.`,
        link: () => link(['/administration/subscriptions']),
        ...subscriptionItem,
        // The verification error is a code: shown as the label the cloud account pages use.
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'customer'),
            cloudVerificationErrorLabel(paramText(item.params, 'error')) ?? paramText(item.params, 'error'),
          ),
        itemLink: (item) =>
          paramText(item.params, 'subscriptionId')
            ? link([
                '/administration/subscriptions',
                paramText(item.params, 'subscriptionId'),
                'services',
                item.id,
                'details',
              ])
            : link(['/administration/subscriptions']),
      },
      'decabill.subscriptions.customer_dns_account_invalid': {
        icon: 'globe2',
        title: $localize`:@@featureBillingActionCenter-customerDnsAccountInvalidTitle:Customer DNS accounts invalid`,
        description: $localize`:@@featureBillingActionCenter-customerDnsAccountInvalidDescription:Services use domains in customer DNS accounts whose credentials the provider rejects.`,
        link: () => link(['/administration/subscriptions']),
        ...subscriptionItem,
        // The verification error is a code: shown as the label the DNS account pages use.
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'customer'),
            dnsVerificationErrorLabel(paramText(item.params, 'error')) ?? paramText(item.params, 'error'),
          ),
        itemLink: (item) =>
          paramText(item.params, 'subscriptionId')
            ? link([
                '/administration/subscriptions',
                paramText(item.params, 'subscriptionId'),
                'services',
                item.id,
                'details',
              ])
            : link(['/administration/subscriptions']),
      },
      'decabill.subscriptions.server_deletion_failed': {
        icon: 'hdd-network',
        title: $localize`:@@featureBillingActionCenter-serverDeletionFailedTitle:Servers not deleted`,
        description: $localize`:@@featureBillingActionCenter-serverDeletionFailedDescription:Ended services whose server could not be deleted at the provider and may still cause costs. The deletion is retried automatically.`,
        link: () => link(['/administration/subscriptions']),
        ...subscriptionItem,
        itemLink: endedSubscriptionLink,
      },
      'decabill.subscriptions.left_in_customer_cloud': {
        icon: 'cloud-arrow-down',
        title: $localize`:@@featureBillingActionCenter-leftInCustomerCloudTitle:Servers left in customer clouds`,
        description: $localize`:@@featureBillingActionCenter-leftInCustomerCloudDescription:Ended services whose server could not be deleted in the customer's cloud account (last 30 days).`,
        link: () => link(['/administration/subscriptions']),
        ...subscriptionItem,
        itemLink: endedSubscriptionLink,
      },
      'decabill.subscriptions.addon_failed': {
        icon: 'puzzle',
        title: $localize`:@@featureBillingActionCenter-addonFailedTitle:Add-ons failed`,
        description: $localize`:@@featureBillingActionCenter-addonFailedDescription:Add-ons of active subscriptions could not be activated.`,
        link: () => link(['/administration/subscriptions']),
        ...subscriptionItem,
      },
      'decabill.subscriptions.config_change_failed': {
        icon: 'sliders',
        title: $localize`:@@featureBillingActionCenter-configChangeFailedTitle:Configuration changes failed`,
        description: $localize`:@@featureBillingActionCenter-configChangeFailedDescription:Requested plan or configuration changes were not applied.`,
        link: () => link(['/administration/subscriptions']),
        ...subscriptionItem,
      },
      'decabill.subscriptions.backorder_failed': {
        icon: 'box-seam',
        title: $localize`:@@featureBillingActionCenter-backorderFailedTitle:Backorders failed`,
        description: $localize`:@@featureBillingActionCenter-backorderFailedDescription:Orders waiting for capacity could not be fulfilled.`,
        link: () => link(['/administration/backorders']),
        itemTitle: (item) => joinParts(paramText(item.params, 'customer'), paramText(item.params, 'plan')) ?? '',
        itemMeta: (item) => paramText(item.params, 'error') || null,
      },
      'decabill.subscriptions.confirmation_pending': {
        icon: 'hourglass-split',
        title: $localize`:@@featureBillingActionCenter-planOrdersConfirmationTitle:Plan orders awaiting confirmation`,
        description: $localize`:@@featureBillingActionCenter-planOrdersConfirmationDescription:Confirm or decline orders of plans that need your confirmation.`,
        link: () => link(['/administration/subscriptions']),
        itemTitle: (item) =>
          joinParts(paramText(item.params, 'customer'), paramText(item.params, 'label')) ??
          paramText(item.params, 'number'),
        itemMeta: (item) => paramText(item.params, 'number') || null,
      },
      'decabill.subscriptions.services_suspended': {
        icon: 'pause-circle',
        title: $localize`:@@featureBillingActionCenter-servicesSuspendedTitle:Suspended services`,
        description: $localize`:@@featureBillingActionCenter-servicesSuspendedDescription:Customers cannot use or change these services. Lift the suspension once the reason is resolved; suspensions because of overdue invoices end automatically after payment.`,
        link: () => link(['/administration/subscriptions']),
        itemTitle: (item) => paramText(item.params, 'label') || paramText(item.params, 'customer'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'customer'),
            paramText(item.params, 'source') === 'dunning'
              ? $localize`:@@featureBillingActionCenter-suspendedByDunning:Overdue invoices`
              : $localize`:@@featureBillingActionCenter-suspendedByAdmin:Suspended by an admin`,
            paramText(item.params, 'reason'),
          ),
        itemLink: (item) =>
          paramText(item.params, 'subscriptionId') && paramText(item.params, 'itemId')
            ? link([
                '/administration/subscriptions',
                paramText(item.params, 'subscriptionId'),
                'services',
                paramText(item.params, 'itemId'),
                'details',
              ])
            : link(['/administration/subscriptions']),
      },
      // --- services (host management add-ons) ----------------------------------------------------------------------------
      'decabill.services.antivirus_threats': {
        icon: 'bug',
        title: $localize`:@@featureBillingActionCenter-servicesAntivirusThreatsTitle:Services with open threats`,
        description: $localize`:@@featureBillingActionCenter-servicesAntivirusThreatsDescription:Antivirus scans found infected files that were not quarantined or deleted yet. Handle the findings or run a full scan.`,
        ...serviceItem('antivirus'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'count')
              ? $localize`:@@featureBillingActionCenter-servicesAntivirusThreatsCount:${paramText(item.params, 'count')}:count: open findings`
              : null,
            paramText(item.params, 'number'),
            paramText(item.params, 'customer'),
          ),
      },
      'decabill.services.antivirus_scanner_down': {
        icon: 'shield-slash',
        title: $localize`:@@featureBillingActionCenter-servicesAntivirusScannerDownTitle:Virus scanner stopped`,
        description: $localize`:@@featureBillingActionCenter-servicesAntivirusScannerDownDescription:The resident virus scanner (clamd) of these services is not running although they use the daemon mode. Check the Antivirus tab of the service.`,
        ...serviceItem('antivirus'),
      },
      'decabill.services.antivirus_signatures_outdated': {
        icon: 'hourglass-bottom',
        title: $localize`:@@featureBillingActionCenter-servicesAntivirusSignaturesOutdatedTitle:Virus signatures outdated`,
        description: $localize`:@@featureBillingActionCenter-servicesAntivirusSignaturesOutdatedDescription:The virus signatures of these services are older than three days. Update them in the Antivirus tab of the service.`,
        ...serviceItem('antivirus'),
      },
      'decabill.services.reboot_required': {
        icon: 'arrow-clockwise',
        title: $localize`:@@featureBillingActionCenter-servicesRebootRequiredTitle:Reboot required`,
        description: $localize`:@@featureBillingActionCenter-servicesRebootRequiredDescription:These servers need a reboot to finish installing updates.`,
        ...serviceItem('update-manager'),
      },
      'decabill.services.security_updates_pending': {
        icon: 'shield-exclamation',
        title: $localize`:@@featureBillingActionCenter-servicesSecurityUpdatesPendingTitle:Security updates pending`,
        description: $localize`:@@featureBillingActionCenter-servicesSecurityUpdatesPendingDescription:Security updates are available for these servers. Install them in the Updates tab of the service.`,
        ...serviceItem('update-manager'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'count')
              ? $localize`:@@featureBillingActionCenter-servicesSecurityUpdatesCount:${paramText(item.params, 'count')}:count: security updates`
              : null,
            paramText(item.params, 'number'),
            paramText(item.params, 'customer'),
          ),
      },
      'decabill.services.app_installations_failing': {
        icon: 'grid-3x3-gap',
        title: $localize`:@@featureBillingActionCenter-servicesAppInstallationsFailingTitle:Applications need attention`,
        description: $localize`:@@featureBillingActionCenter-servicesAppInstallationsFailingDescription:Applications of the Application Store on these servers failed to install, update or run. Check the Applications tab of the service.`,
        ...serviceItem('application-store'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'count')
              ? $localize`:@@featureBillingActionCenter-servicesAppInstallationsFailingCount:${paramText(item.params, 'count')}:count: applications failing`
              : null,
            paramText(item.params, 'number'),
            paramText(item.params, 'customer'),
          ),
      },
      'decabill.services.backups_failed': {
        icon: 'cloud-slash',
        title: $localize`:@@featureBillingActionCenter-servicesBackupsFailedTitle:Backups failed`,
        description: $localize`:@@featureBillingActionCenter-servicesBackupsFailedDescription:The latest backup of these services failed. Check the Backups tab of the service for the reason.`,
        ...serviceItem('backups'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'count')
              ? $localize`:@@featureBillingActionCenter-servicesBackupsFailedCount:${paramText(item.params, 'count')}:count: plans failing`
              : null,
            paramText(item.params, 'number'),
            paramText(item.params, 'customer'),
          ),
      },
      'decabill.services.backups_overdue': {
        icon: 'clock-history',
        title: $localize`:@@featureBillingActionCenter-servicesBackupsOverdueTitle:Backups overdue`,
        description: $localize`:@@featureBillingActionCenter-servicesBackupsOverdueDescription:These services have had no usable backup for longer than their schedule allows. Check the Backups tab of the service.`,
        ...serviceItem('backups'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'count')
              ? $localize`:@@featureBillingActionCenter-servicesBackupsOverdueCount:${paramText(item.params, 'count')}:count: plans overdue`
              : null,
            paramText(item.params, 'number'),
            paramText(item.params, 'customer'),
          ),
      },
      'decabill.services.backups_no_target': {
        icon: 'cloud-minus',
        title: $localize`:@@featureBillingActionCenter-servicesBackupsNoTargetTitle:No backup target`,
        description: $localize`:@@featureBillingActionCenter-servicesBackupsNoTargetDescription:The customers of these services have not set up a backup target yet, so nothing is being backed up.`,
        ...serviceItem('backups'),
      },
      'decabill.services.alerts_active': {
        icon: 'bell',
        title: $localize`:@@featureBillingActionCenter-servicesAlertsActiveTitle:Services with critical alerts`,
        description: $localize`:@@featureBillingActionCenter-servicesAlertsActiveDescription:Critical alerts of these services are active. Check the Alerts tab of the service.`,
        ...serviceItem('alert-manager'),
      },
      'decabill.services.interconnect_link_down': {
        icon: 'diagram-3',
        title: $localize`:@@featureBillingActionCenter-servicesInterconnectLinkDownTitle:Interconnect links down`,
        description: $localize`:@@featureBillingActionCenter-servicesInterconnectLinkDownDescription:Links of these servers to other members of their Interconnect network are down. Check the Interconnect tab of the service.`,
        ...serviceItem('interconnect'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'count')
              ? $localize`:@@featureBillingActionCenter-servicesInterconnectLinkDownCount:${paramText(item.params, 'count')}:count: links down`
              : null,
            paramText(item.params, 'number'),
            paramText(item.params, 'customer'),
          ),
      },
      // --- inventory -----------------------------------------------------------------------------------------------------
      // --- shop orders --------------------------------------------------------------------------------------------------
      'decabill.orders.confirmation_pending': {
        icon: 'bag-check',
        title: $localize`:@@featureBillingActionCenter-articleOrdersConfirmationTitle:Article orders awaiting confirmation`,
        description: $localize`:@@featureBillingActionCenter-articleOrdersConfirmationDescription:Confirm or decline shop orders of articles that need your confirmation.`,
        link: () => link(ARTICLE_ORDERS),
        itemTitle: (item) => joinParts(paramText(item.params, 'number'), paramText(item.params, 'customer')) ?? '',
        itemMeta: (item, format) => money(item, format, 'totalNet') || null,
        itemLink: (item) =>
          paramText(item.params, 'number')
            ? link(ARTICLE_ORDERS, { 'ord-q': paramText(item.params, 'number') })
            : link(ARTICLE_ORDERS),
      },
      'decabill.inventory.withdrawal_pending': {
        icon: 'box-arrow-up-right',
        title: $localize`:@@featureBillingActionCenter-withdrawalPendingTitle:Withdrawal requests to decide`,
        description: $localize`:@@featureBillingActionCenter-withdrawalPendingDescription:Accept or reject requested stock withdrawals.`,
        link: () => link(['/administration/inventory/requests']),
        itemTitle: (item) =>
          joinParts(paramText(item.params, 'quantity') + ' x', paramText(item.params, 'article')) ?? '',
        itemMeta: (item) => joinParts(paramText(item.params, 'articleNumber'), paramText(item.params, 'source')),
      },
      'decabill.inventory.awaiting_shipment': {
        icon: 'truck',
        title: $localize`:@@featureBillingActionCenter-awaitingShipmentTitle:Goods waiting for shipment`,
        description: $localize`:@@featureBillingActionCenter-awaitingShipmentDescription:Withdrawn articles with a delivery address are not in a dispatched shipment yet. Add them to a shipment, or close orders picked up in person without a shipment.`,
        link: () => link(['/administration/inventory/requests']),
        itemTitle: (item) =>
          joinParts(paramText(item.params, 'quantity') + ' x', paramText(item.params, 'article')) ?? '',
        itemMeta: (item) => joinParts(paramText(item.params, 'source'), paramText(item.params, 'customer')),
      },
      'decabill.inventory.lending_overdue': {
        icon: 'arrow-return-left',
        title: $localize`:@@featureBillingActionCenter-lendingOverdueTitle:Lent items not returned`,
        description: $localize`:@@featureBillingActionCenter-lendingOverdueDescription:The return date has passed.`,
        link: () => link(['/administration/inventory/lendings']),
        itemTitle: (item) => joinParts(paramText(item.params, 'number'), paramText(item.params, 'article')) ?? '',
        itemMeta: (item, format) =>
          joinParts(
            paramText(item.params, 'borrower'),
            paramText(item.params, 'dueDate')
              ? $localize`:@@featureBillingActionCenter-dueSince:due ${format.date(paramText(item.params, 'dueDate'))}:date:`
              : null,
          ),
        itemLink: (item) =>
          link(['/administration/inventory/lendings'], { 'lnd-q': paramText(item.params, 'number') || undefined }),
      },
      'decabill.inventory.low_stock': {
        icon: 'box2',
        title: $localize`:@@featureBillingActionCenter-lowStockTitle:Low stock`,
        description: $localize`:@@featureBillingActionCenter-lowStockDescription:Articles at or below their reorder point. Reorder in time.`,
        link: () => link(['/administration/inventory/articles']),
        itemTitle: (item) => paramText(item.params, 'article'),
        itemMeta: (item) =>
          $localize`:@@featureBillingActionCenter-lowStockMeta:${paramText(item.params, 'articleNumber')}:number:, on hand ${paramText(item.params, 'onHand')}:onHand: (reorder at ${paramText(item.params, 'reorderPoint')}:reorderPoint:)`,
        itemLink: (item) => link(['/administration/inventory/articles', item.id]),
      },
      // --- cost accounting -----------------------------------------------------------------------------------------------
      'decabill.cost_centers.no_default': {
        icon: 'diagram-3',
        title: $localize`:@@featureBillingActionCenter-costCentersNoDefaultTitle:Choose a default cost center`,
        description: $localize`:@@featureBillingActionCenter-costCentersNoDefaultDescription:Bookings without an assignment stay unassigned until one cost center is the default.`,
        link: () => link(['/administration/cost-centers']),
      },
      'decabill.cost_centers.unassigned': {
        icon: 'question-circle',
        title: $localize`:@@featureBillingActionCenter-costCentersUnassignedTitle:Bookings without cost center`,
        description: $localize`:@@featureBillingActionCenter-costCentersUnassignedDescription:Recent documents booked without a cost center. Assign defaults, then rebuild the period.`,
        link: () => link(['/administration/cost-centers/journal'], { costCenterId: 'unassigned' }),
        itemTitle: (item) => paramText(item.params, 'documentNumber') || paramText(item.params, 'sourceType'),
        itemMeta: (item, format) => money(item, format, 'amount'),
        itemLink: () => link(['/administration/cost-centers/assignments']),
      },
      // --- accounting ----------------------------------------------------------------------------------------------------
      'decabill.accounting.unbooked_documents': {
        icon: 'journal-x',
        title: $localize`:@@featureBillingActionCenter-unbookedTitle:Documents not booked`,
        description: $localize`:@@featureBillingActionCenter-unbookedDescription:Issued or voided documents without a ledger entry. Check the posting issues.`,
        link: () => link(ACCOUNTING),
        itemTitle: (item) => paramText(item.params, 'number'),
        itemMeta: (item, format) =>
          joinParts(
            item.params['kind'] === 'supplier_invoice'
              ? $localize`:@@featureBillingActionCenter-kindSupplierInvoice:Supplier invoice`
              : $localize`:@@featureBillingActionCenter-kindInvoice:Invoice`,
            money(item, format),
          ),
        itemLink: (item) => (item.params['kind'] === 'supplier_invoice' ? payableLink(item) : invoiceLink(item)),
      },
      'decabill.accounting.posting_issues': {
        icon: 'bug',
        title: $localize`:@@featureBillingActionCenter-postingIssuesTitle:Posting issues`,
        description: $localize`:@@featureBillingActionCenter-postingIssuesDescription:Automatic bookings failed (e.g. a missing account mapping). Fix the cause; they are retried.`,
        link: () => link(ACCOUNTING),
        itemTitle: (item) =>
          joinParts(paramText(item.params, 'sourceType'), paramText(item.params, 'sourceEvent')) ?? '',
        itemMeta: (item) => paramText(item.params, 'error') || null,
      },
      'decabill.accounting.bank_unmatched': {
        icon: 'bank2',
        title: $localize`:@@featureBillingActionCenter-bankUnmatchedTitle:Bank transactions to reconcile`,
        description: $localize`:@@featureBillingActionCenter-bankUnmatchedDescription:Booked transactions without a matching document.`,
        link: () => link([...ACCOUNTING, 'banking']),
        ...bankItem,
      },
      'decabill.accounting.bank_suggested': {
        icon: 'magic',
        title: $localize`:@@featureBillingActionCenter-bankSuggestedTitle:Matches to confirm`,
        description: $localize`:@@featureBillingActionCenter-bankSuggestedDescription:Bank transactions with a suggested match. Confirm or correct them.`,
        link: () => link([...ACCOUNTING, 'banking']),
        ...bankItem,
      },
      'decabill.accounting.bank_import_failed': {
        icon: 'file-earmark-x',
        title: $localize`:@@featureBillingActionCenter-bankImportFailedTitle:Bank imports failed`,
        description: $localize`:@@featureBillingActionCenter-bankImportFailedDescription:Statement files could not be imported. Check the file and import it again.`,
        link: () => link([...ACCOUNTING, 'banking']),
        itemTitle: (item) => paramText(item.params, 'fileName'),
        // Why it failed (e.g. no financial account for the statement's IBAN) and when it was uploaded.
        itemMeta: (item, format) =>
          joinParts(
            paramText(item.params, 'error'),
            paramText(item.params, 'format').toUpperCase(),
            item.occurredAt
              ? $localize`:@@featureBillingActionCenter-uploadedOn:uploaded ${format.date(item.occurredAt)}:date:`
              : null,
          ),
      },
      'decabill.accounting.vat_return_due': {
        icon: 'calendar-check',
        title: $localize`:@@featureBillingActionCenter-vatReturnDueTitle:VAT returns to file`,
        description: $localize`:@@featureBillingActionCenter-vatReturnDueDescription:Draft returns of finished periods. Review, file and mark them as submitted.`,
        link: () => link([...ACCOUNTING, 'vat-returns']),
        itemTitle: (item, format) =>
          joinParts(
            paramText(item.params, 'definition'),
            `${format.date(paramText(item.params, 'periodStart'))} - ${format.date(paramText(item.params, 'periodEnd'))}`,
          ) ?? '',
        itemMeta: (item, format) =>
          paramText(item.params, 'resultAmount') ? money(item, format, 'resultAmount') : null,
      },
      // --- delivery (spooler, letters) ------------------------------------------------------------------------------
      'decabill.spooler.failed': {
        icon: 'printer',
        title: $localize`:@@featureBillingActionCenter-spoolerFailedTitle:Printouts and sends failed`,
        description: $localize`:@@featureBillingActionCenter-spoolerFailedDescription:Background jobs that gave up. Retry them on the Spooler page; failed sends left their document unsent.`,
        link: () => link(['/administration/spooler']),
        itemTitle: (item) => paramText(item.params, 'title'),
        itemMeta: (item) => paramText(item.params, 'error') || null,
        itemLink: () => link(['/administration/spooler']),
      },
      'decabill.letters.attention': {
        icon: 'mailbox',
        title: $localize`:@@featureBillingActionCenter-lettersAttentionTitle:Letters need attention`,
        description: $localize`:@@featureBillingActionCenter-lettersAttentionDescription:The postal provider could not process or deliver these letters. Check the address and send the document again.`,
        link: () => link(INVOICES),
        itemTitle: (item) => paramText(item.params, 'number'),
        itemMeta: (item) =>
          joinParts(
            paramText(item.params, 'status') === 'undeliverable'
              ? $localize`:@@featureBillingActionCenter-letterUndeliverable:Undeliverable`
              : $localize`:@@featureBillingActionCenter-letterActionRequired:Needs action at the provider`,
            paramText(item.params, 'reason'),
          ),
        itemLink: (item) =>
          paramText(item.params, 'documentType') === 'offer' ||
          paramText(item.params, 'documentType') === 'order_confirmation'
            ? paramText(item.params, 'number')
              ? // Order confirmations are numbered `{offerNumber}-OC`: search the offer.
                link(OFFERS, { 'off-q': paramText(item.params, 'number').replace(/-OC$/, '') })
              : link(OFFERS)
            : paramText(item.params, 'number')
              ? link(INVOICES, { 'inv-q': paramText(item.params, 'number').replace(/-CN$/, '') })
              : link(INVOICES),
      },
      // --- fleet (vehicles, logbook) -----------------------------------------------------------------------------------
      'decabill.vehicles.maintenance_overdue': {
        icon: 'wrench-adjustable',
        title: $localize`:@@featureBillingActionCenter-vehicleMaintenanceOverdueTitle:Vehicle maintenance overdue`,
        description: $localize`:@@featureBillingActionCenter-vehicleMaintenanceOverdueDescription:Inspections, services or other maintenance passed their due date or mileage. Schedule them and record them when done.`,
        link: () => link([VEHICLES, 'maintenance']),
        ...maintenanceItem,
      },
      'decabill.vehicles.maintenance_due': {
        icon: 'wrench',
        title: $localize`:@@featureBillingActionCenter-vehicleMaintenanceDueTitle:Vehicle maintenance due soon`,
        description: $localize`:@@featureBillingActionCenter-vehicleMaintenanceDueDescription:Maintenance within its lead time. Plan the appointment in time.`,
        link: () => link([VEHICLES, 'maintenance']),
        ...maintenanceItem,
      },
      'decabill.vehicles.licence_check_due': {
        icon: 'person-vcard',
        title: $localize`:@@featureBillingActionCenter-vehicleLicenceCheckTitle:Driving licence checks due`,
        description: $localize`:@@featureBillingActionCenter-vehicleLicenceCheckDescription:Drivers whose periodic licence check is due or whose last check failed. Check the licence and record the result.`,
        link: () => link([VEHICLES, 'drivers']),
        itemTitle: (item) => paramText(item.params, 'driverName'),
        itemMeta: (item, format) =>
          joinParts(
            licenceResultLabel(paramText(item.params, 'result')),
            paramText(item.params, 'dueOn')
              ? $localize`:@@featureBillingActionCenter-licenceCheckDueOn:due ${format.date(paramText(item.params, 'dueOn'))}:date:`
              : null,
          ),
        itemLink: () => link([VEHICLES, 'drivers']),
      },
      'decabill.vehicles.trips_incomplete': {
        icon: 'journal-x',
        title: $localize`:@@featureBillingActionCenter-vehicleTripsIncompleteTitle:Incomplete logbook entries`,
        description: $localize`:@@featureBillingActionCenter-vehicleTripsIncompleteDescription:Trips without purpose, destination or other mandatory details. Complete them within the edit window, otherwise the logbook is not accepted by the tax office.`,
        link: () => link([VEHICLES, 'logbook'], { status: 'incomplete' }),
        itemTitle: (item) => paramText(item.params, 'licensePlate'),
        itemMeta: (item, format) =>
          joinParts(
            paramText(item.params, 'sequence')
              ? $localize`:@@featureBillingActionCenter-vehicleTripSequence:Trip ${paramText(item.params, 'sequence')}:sequence:`
              : null,
            format.date(item.occurredAt),
          ),
        itemLink: (item) =>
          link([VEHICLES, 'logbook'], {
            status: 'incomplete',
            vehicleId: paramText(item.params, 'vehicleId') || undefined,
          }),
      },
      'decabill.vehicles.accidents_open': {
        icon: 'car-front',
        title: $localize`:@@featureBillingActionCenter-vehicleAccidentsOpenTitle:Open accidents`,
        description: $localize`:@@featureBillingActionCenter-vehicleAccidentsOpenDescription:Accidents whose claim or repair is not finished yet. Follow up with the insurer and the workshop.`,
        link: () => link([VEHICLES, 'accidents']),
        itemTitle: (item) => paramText(item.params, 'accidentNumber'),
        itemMeta: (item) =>
          joinParts(paramText(item.params, 'licensePlate'), accidentStatusLabel(paramText(item.params, 'status'))),
        itemLink: (item) => link([VEHICLES, 'accidents'], { accidentId: item.id }),
      },
      'decabill.domains.order_failed': {
        icon: 'link-45deg',
        title: $localize`:@@featureBillingActionCenter-domainsOrderFailedTitle:Domain orders failed`,
        description: $localize`:@@featureBillingActionCenter-domainsOrderFailedDescription:The registrar refused these registrations or transfers. Open the domain for the reason, then try again or withdraw the order.`,
        ...domainItem,
      },
      'decabill.domains.renewal_failed': {
        icon: 'arrow-repeat',
        title: $localize`:@@featureBillingActionCenter-domainsRenewalFailedTitle:Domain changes failed`,
        description: $localize`:@@featureBillingActionCenter-domainsRenewalFailedDescription:A renewal or another change of these domains failed at the registrar. Unrenewed domains expire.`,
        ...domainItem,
      },
      'decabill.domains.order_blocked': {
        icon: 'hourglass-split',
        title: $localize`:@@featureBillingActionCenter-domainsOrderBlockedTitle:Domain orders waiting for the registrar account`,
        description: $localize`:@@featureBillingActionCenter-domainsOrderBlockedDescription:These orders continue by themselves once the credentials, the balance or the allowed addresses of the registrar account are fixed.`,
        ...domainItem,
      },
      'decabill.domains.zone_blocked': {
        icon: 'diagram-3',
        title: $localize`:@@featureBillingActionCenter-domainsZoneBlockedTitle:DNS zone not created`,
        description: $localize`:@@featureBillingActionCenter-domainsZoneBlockedDescription:The DNS zone of these domains already exists elsewhere or cannot be created. The domains are registered, but have no DNS here.`,
        ...domainItem,
      },
      'decabill.domains.owner_unverified': {
        icon: 'envelope-exclamation',
        title: $localize`:@@featureBillingActionCenter-domainsOwnerUnverifiedTitle:Domain owner not confirmed`,
        description: $localize`:@@featureBillingActionCenter-domainsOwnerUnverifiedDescription:The owner of these domains has not confirmed the email address yet. The registry may suspend them.`,
        ...domainItem,
      },
      'decabill.domains.registrar_problem': {
        icon: 'plug',
        title: $localize`:@@featureBillingActionCenter-domainsRegistrarProblemTitle:Registrar account problem`,
        description: $localize`:@@featureBillingActionCenter-domainsRegistrarProblemDescription:The last check of these registrar accounts failed. Orders and renewals wait until the access works again.`,
        ...registrarItem,
      },
      'decabill.domains.registrar_balance_low': {
        icon: 'wallet2',
        title: $localize`:@@featureBillingActionCenter-domainsRegistrarBalanceLowTitle:Registrar balance low`,
        description: $localize`:@@featureBillingActionCenter-domainsRegistrarBalanceLowDescription:Top up these accounts: registrations and renewals are paid from the balance.`,
        ...registrarItem,
        itemMeta: (item, format) => money(item, format, 'amount') || null,
      },
      'decabill.datev.export_failed': {
        icon: 'cloud-slash',
        title: $localize`:@@featureBillingActionCenter-datevFailedTitle:DATEV exports failed`,
        description: $localize`:@@featureBillingActionCenter-datevFailedDescription:Run the export of these periods again after fixing the cause.`,
        link: () => link(['/administration/datev-exports']),
        itemTitle: (item) => paramText(item.params, 'period'),
        itemMeta: (item) => paramText(item.params, 'error') || null,
      },
    },
  };
}

/** Where the shared platform items lead in the billing console. */
export const DECABILL_PLATFORM_ACTION_LINKS = {
  updates: link(['/updates']),
  webhooks: link(['/webhooks']),
  emailSettings: link(SETTINGS),
};
