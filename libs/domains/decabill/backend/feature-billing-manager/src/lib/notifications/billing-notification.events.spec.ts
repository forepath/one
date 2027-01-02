import { readFileSync } from 'fs';
import { join } from 'path';

import { findWebhookEventCatalogViolations } from '@forepath/shared/backend';

import { BILLING_NOTIFICATION_EVENTS } from './billing-notification.events';

describe('BILLING_NOTIFICATION_EVENTS', () => {
  it('contains unique event type strings', () => {
    expect(new Set(BILLING_NOTIFICATION_EVENTS).size).toBe(BILLING_NOTIFICATION_EVENTS.length);
  });

  // The events of contributors are checked in the application, which knows all of them
  it('lists every catalog event in the OpenAPI DecabillWebhookEventType enum', () => {
    const spec = readFileSync(join(__dirname, '../../../spec/openapi.yaml'), 'utf8');
    const block =
      spec.split('    DecabillWebhookEventType:\n')[1]?.split('\n    WebhookEventTypeResponseDto:')[0] ?? '';
    const documented = [...block.matchAll(/^ {8}- ([a-z_.]+)$/gm)].map((match) => match[1]);

    expect(documented).toEqual(expect.arrayContaining([...BILLING_NOTIFICATION_EVENTS]));
    expect(new Set(documented).size).toBe(documented.length);
  });

  it('follows the shared webhook event naming convention', () => {
    expect(findWebhookEventCatalogViolations(BILLING_NOTIFICATION_EVENTS)).toEqual({ invalid: [], duplicates: [] });
  });

  it('no longer exposes legacy names (renamed by UnifyBillingWebhookEventNames1793800000000)', () => {
    for (const legacy of [
      'payment.auto.initiated',
      'payment.auto.retry_scheduled',
      'payment.auto.exhausted',
      'addon.container_manager.collection_failed',
      'ticket.attachment.created',
      'ticket.attachment.deleted',
    ]) {
      expect(BILLING_NOTIFICATION_EVENTS).not.toContain(legacy);
    }
  });

  it('includes cross-application sync events', () => {
    expect(BILLING_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'invoice.paid',
        'customer_profile.created',
        'customer_profile.updated',
        'customer_profile.deleted',
        'supplier_creditor.allocated',
      ]),
    );
  });

  it('includes identity, project, milestone, time entry, ticket, and auto-billing events', () => {
    expect(BILLING_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'user.created',
        'user.updated',
        'user.deleted',
        'mcp.settings_updated',
        'project.created',
        'project.updated',
        'project.deleted',
        'milestone.created',
        'milestone.updated',
        'milestone.deleted',
        'time_entry.created',
        'time_entry.updated',
        'time_entry.deleted',
        'ticket.created',
        'ticket.updated',
        'ticket.deleted',
        'ticket.comment.created',
        'attachment.created',
        'attachment.deleted',
        'datev_export.started',
        'datev_export.completed',
        'datev_export.failed',
        'datev.debtor_range_exhausted',
        'auto_billing.enabled',
        'auto_billing.disabled',
        'payment_method.attached',
        'customer_trust.level_changed',
        'payment.auto_initiated',
        'payment.auto_retry_scheduled',
        'payment.auto_exhausted',
        'subscription.cancel_scheduled',
        'subscription.resumed',
        'subscription.period_charged',
        'subscription.ssh_access_granted',
        'subscription.provisioned',
        'subscription.provision_failed',
        'subscription.service.removed',
        'service_plan.price_recalculated',
        'subscription.price_changed',
        'addon.activated',
        'addon.collection_failed',
        'addon.action_performed',
        'meter.created',
        'meter.updated',
        'meter.deleted',
        'service_plan.meter_attached',
        'service_plan.meter_updated',
        'service_plan.meter_detached',
        'addon.meter_attached',
        'addon.meter_updated',
        'addon.meter_detached',
        'service_type.meter_attached',
        'service_type.meter_updated',
        'service_type.meter_detached',
        'service_type.allowed_providers_changed',
        'service_plan.allowed_providers_changed',
        'service_plan.allowed_os_images_changed',
        'usage.recorded',
        'usage.updated',
        'usage.deleted',
        'application.update_available',
        'application.update_check_failed',
        'application.instance_outdated',
        'application.dependency_health_changed',
        'search.reindex.started',
        'search.reindex.completed',
        'search.reindex.failed',
        'search.document.sync_failed',
      ]),
    );
  });

  it('includes send, letter, spool job and accounting events', () => {
    expect(BILLING_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'invoice.sent',
        'offer.sent',
        'offer.updated',
        'offer.deleted',
        'dunning_notice.sent',
        'letter.submitted',
        'letter.sent',
        'letter.delivered',
        'letter.undeliverable',
        'letter.action_required',
        'letter.canceled',
        'spool_job.completed',
        'spool_job.failed',
        'spool_job.canceled',
        'accounting.journal_entry.posted',
        'accounting.journal_entry.reversed',
        'accounting.posting_issue.created',
        'accounting.posting_issue.resolved',
        'accounting.bank_import.completed',
        'accounting.bank_import.failed',
        'accounting.bank_import.rolled_back',
        'accounting.bank_transaction.matched',
        'accounting.bank_transaction.unmatched',
        'accounting.bank_transaction.ignored',
        'accounting.financial_account.sync_failed',
        'accounting.period.locked',
        'accounting.fiscal_year.opened',
        'accounting.fiscal_year.closed',
        'accounting.vat_return.computed',
        'accounting.vat_return.submitted',
        'accounting.vat_return.paid',
        'accounting.account.created',
        'accounting.account.updated',
        'accounting.account.deleted',
        'accounting.chart.created',
        'accounting.chart.accounts_imported',
        'accounting.fixed_asset.created',
        'accounting.fixed_asset.disposed',
        'accounting.depreciation.booked',
      ]),
    );
  });

  it('includes catalog CRUD, promotion, draft, warehouse, backorder, setting, file and fleet follow-up events', () => {
    expect(BILLING_NOTIFICATION_EVENTS).toEqual(
      expect.arrayContaining([
        'service_type.created',
        'service_type.updated',
        'service_type.deleted',
        'service_plan.created',
        'service_plan.updated',
        'service_plan.deleted',
        'addon.created',
        'addon.updated',
        'addon.deleted',
        'script.created',
        'script.updated',
        'script.deleted',
        'promotion.created',
        'promotion.updated',
        'promotion.deactivated',
        'promotion.redemption.created',
        'invoice.updated',
        'invoice.deleted',
        'supplier_invoice.updated',
        'supplier_invoice.deleted',
        'warehouse.created',
        'warehouse.updated',
        'warehouse.deleted',
        'warehouse.compartment.created',
        'warehouse.compartment.updated',
        'warehouse.compartment.deleted',
        'backorder.created',
        'backorder.fulfilled',
        'backorder.canceled',
        'dunning_level.updated',
        'setting.updated',
        'setting.deleted',
        'file.created',
        'vehicle.fuel_entry.updated',
        'vehicle.maintenance.created',
        'vehicle.maintenance.updated',
        'vehicle.maintenance.deleted',
        'vehicle.maintenance_record.deleted',
        'vehicle.licence_check.deleted',
        'vehicle.licence_check.overdue',
      ]),
    );
  });
});
