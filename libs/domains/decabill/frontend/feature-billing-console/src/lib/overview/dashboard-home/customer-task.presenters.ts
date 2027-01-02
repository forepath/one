import type { CustomerTask } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';

import type { ContributorUiModule } from '../../contributors/contributor-ui.types';

import type { CustomerTaskPresenter, CustomerTaskPresenters, CustomerTaskRecord } from './customer-task.types';

export interface CustomerTaskRow {
  task: CustomerTask;
  key: string;
  title: string;
  meta: string;
  link: string;
  icon: string;
  severityLabel: string;
}

const text = (task: CustomerTaskRecord, key: string): string => String(task.params[key] ?? '').trim();

/** Page of the task's service, on the tab that solves it. */
export function customerTaskServiceLink(task: CustomerTaskRecord, tab = 'details'): string {
  const [subscriptionId, itemId] = [text(task, 'subscriptionId'), text(task, 'serviceItemId')].map(encodeURIComponent);

  return subscriptionId && itemId ? `/subscriptions/${subscriptionId}/services/${itemId}/${tab}` : '/orders';
}

const joined = (...parts: string[]): string => parts.filter(Boolean).join(', ');
const date = (task: CustomerTaskRecord, key: string): string => formatBillingDate(text(task, key), '');
const expiry = (task: CustomerTaskRecord): string => {
  const expiresAt = date(task, 'expiresAt');

  return expiresAt ? $localize`:@@featureOverview-taskExpires:Expires ${expiresAt}:date:` : '';
};
const invoiceMeta = (task: CustomerTaskRecord): string =>
  joined(formatBillingMoney(Number(text(task, 'amount')), text(task, 'currency')), date(task, 'dueDate'));
const PRESENTERS: CustomerTaskPresenters = {
  'invoice.overdue': {
    title: (task) =>
      $localize`:@@featureOverview-taskInvoiceOverdue:Pay overdue invoice ${text(task, 'number')}:number:`,
    meta: invoiceMeta,
    link: () => '/invoices',
  },
  'invoice.due': {
    title: (task) => $localize`:@@featureOverview-taskInvoiceDue:Pay invoice ${text(task, 'number')}:number:`,
    meta: invoiceMeta,
    link: () => '/invoices',
  },
  'offer.pending': {
    title: (task) => $localize`:@@featureOverview-taskOffer:Decide on offer ${text(task, 'number')}:number:`,
    meta: expiry,
    link: () => '/offers',
  },
  'document.sign': {
    title: (task) => $localize`:@@featureOverview-taskDocument:Sign ${text(task, 'title')}:title:`,
    meta: expiry,
    link: (task) => `/documents/${encodeURIComponent(text(task, 'documentId'))}`,
  },
  'domain.owner_unverified': {
    title: (task) => $localize`:@@featureOverview-taskDomainOwner:Confirm the owner of ${text(task, 'name')}:name:`,
    link: (task) => customerTaskServiceLink(task, 'domain'),
  },
  'domain.nameservers_required': {
    title: (task) =>
      $localize`:@@featureOverview-taskDomainNameservers:Set nameservers for ${text(task, 'name')}:name:`,
    link: (task) => customerTaskServiceLink(task, 'domain'),
  },
  'cloud_account.invalid': {
    title: (task) =>
      $localize`:@@featureOverview-taskCloudAccount:Update the credentials of cloud account ${text(task, 'name')}:name:`,
    link: (task) => `/cloud-accounts/${encodeURIComponent(text(task, 'accountId'))}`,
  },
  'dns_account.invalid': {
    title: (task) =>
      $localize`:@@featureOverview-taskDnsAccount:Update the credentials of DNS account ${text(task, 'name')}:name:`,
    link: (task) => `/cloud-accounts/dns/${encodeURIComponent(text(task, 'accountId'))}`,
  },
  'service.antivirus_threats': {
    title: (task) => $localize`:@@featureOverview-taskThreats:Review malware findings on ${text(task, 'name')}:name:`,
    meta: (task) => text(task, 'count'),
    link: (task) => customerTaskServiceLink(task, 'antivirus'),
  },
  'service.antivirus_scanner_down': {
    title: (task) =>
      $localize`:@@featureOverview-taskScannerDown:Check the stopped antivirus scanner on ${text(task, 'name')}:name:`,
    link: (task) => customerTaskServiceLink(task, 'antivirus'),
  },
  'service.antivirus_signatures_outdated': {
    title: (task) =>
      $localize`:@@featureOverview-taskSignatures:Update antivirus signatures on ${text(task, 'name')}:name:`,
    link: (task) => customerTaskServiceLink(task, 'antivirus'),
  },
  'service.reboot_required': {
    title: (task) => $localize`:@@featureOverview-taskReboot:Restart ${text(task, 'name')}:name: to finish its updates`,
    link: (task) => customerTaskServiceLink(task, 'update-manager'),
  },
  'service.security_updates_pending': {
    title: (task) =>
      $localize`:@@featureOverview-taskSecurityUpdates:Install security updates on ${text(task, 'name')}:name:`,
    meta: (task) => text(task, 'count'),
    link: (task) => customerTaskServiceLink(task, 'update-manager'),
  },
  'service.interconnect_link_down': {
    title: (task) =>
      $localize`:@@featureOverview-taskLinkDown:Check the interrupted Interconnect links of ${text(task, 'name')}:name:`,
    meta: (task) => text(task, 'count'),
    link: (task) => customerTaskServiceLink(task, 'interconnect'),
  },
  'service.app_installations_failing': {
    title: (task) =>
      $localize`:@@featureOverview-taskApps:Check applications that are not running on ${text(task, 'name')}:name:`,
    meta: (task) => text(task, 'count'),
    link: (task) => customerTaskServiceLink(task, 'application-store'),
  },
  'service.backups_failed': {
    title: (task) =>
      $localize`:@@featureOverview-taskBackupsFailed:Check failed backups of ${text(task, 'name')}:name:`,
    meta: (task) => text(task, 'count'),
    link: (task) => customerTaskServiceLink(task, 'backups'),
  },
  'service.backups_overdue': {
    title: (task) =>
      $localize`:@@featureOverview-taskBackupsOverdue:Check overdue backups of ${text(task, 'name')}:name:`,
    meta: (task) => text(task, 'count'),
    link: (task) => customerTaskServiceLink(task, 'backups'),
  },
  'service.backups_no_target': {
    title: (task) =>
      $localize`:@@featureOverview-taskBackupsNoTarget:Choose where backups of ${text(task, 'name')}:name: are stored`,
    link: (task) => customerTaskServiceLink(task, 'backups'),
  },
};
/** Types without own words (an add-on this console does not know): still shown, with the way to the service. */
const FALLBACK: CustomerTaskPresenter = {
  title: (task) => $localize`:@@featureOverview-taskOther:Check ${text(task, 'name')}:name:`,
  link: (task) => customerTaskServiceLink(task),
};

/** Words of the core tasks and of the add-ons (core first). */
export function customerTaskPresenters(modules: readonly ContributorUiModule[]): CustomerTaskPresenters {
  return Object.assign({}, ...modules.map((module) => module.customerTaskPresenters?.() ?? {}), PRESENTERS);
}

/** Rows of the task list: open tasks first, both parts in the order of the server (most urgent first). */
export function customerTaskRows(
  tasks: readonly CustomerTask[],
  presenters: CustomerTaskPresenters,
): CustomerTaskRow[] {
  const ordered = [...tasks].sort((a, b) => Number(!!a.checkedUntil) - Number(!!b.checkedUntil));

  return ordered.map((task) => {
    const presenter = Object.prototype.hasOwnProperty.call(presenters, task.type) ? presenters[task.type] : FALLBACK;

    return {
      task,
      key: `${task.type}|${task.itemId}`,
      title: presenter.title(task).trim(),
      meta: presenter.meta?.(task) ?? '',
      link: presenter.link(task),
      ...severityState(task.severity),
    };
  });
}

function severityState(severity: CustomerTask['severity']): Pick<CustomerTaskRow, 'icon' | 'severityLabel'> {
  if (severity === 'danger') {
    return { icon: 'exclamation-octagon-fill', severityLabel: $localize`:@@featureOverview-taskUrgent:Urgent` };
  }

  return severity === 'warning'
    ? { icon: 'exclamation-triangle-fill', severityLabel: $localize`:@@featureOverview-taskImportant:Important` }
    : { icon: 'info-circle', severityLabel: $localize`:@@featureOverview-taskNormal:Normal` };
}
