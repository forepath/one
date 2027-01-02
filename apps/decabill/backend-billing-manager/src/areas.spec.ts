import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BILLING_JOBS, checkDecabillRegistrations } from '@forepath/decabill/backend';

import { AREAS } from './areas';
import { CONTRIBUTORS } from './contributors';
import { typeormConfig } from './typeorm.config';

describe('AREAS', () => {
  const set = checkDecabillRegistrations([...AREAS, ...CONTRIBUTORS]);

  it('fit together with the contributors', () => {
    expect(set.leftOut).toEqual([]);
    expect(AREAS.map(({ key, kind }) => `${kind} ${key}`)).toEqual([
      'area files',
      'area platform',
      'area settings',
      'area notification-delivery',
      'area notifications',
      'area search-index',
      'area search',
      'area signing',
      'area tax-currency',
      'area profiles',
      'area documents',
      'area output',
    ]);
  });

  it('bring their tables along', () => {
    expect(typeormConfig.entities).toEqual(expect.arrayContaining(AREAS.flatMap(({ entities = [] }) => entities)));
  });

  it('keep the names of their settings, which are stored at customers', () => {
    expect(
      AREAS.flatMap(({ settings = [] }) => ('definitions' in settings ? settings.definitions : settings)).map(
        ({ key, category, type, scope, min, max, defaultValue, restartRequired }) =>
          [key, category, type, scope, min, max, defaultValue, restartRequired].filter(Boolean).join(' '),
      ),
    ).toEqual([
      'STORED_FILES_BACKFILL_INTERVAL background_jobs duration global 300000 true',
      'BILLING_ISSUER_NAME issuer string tenant',
      'BILLING_ISSUER_VAT_ID issuer string tenant',
      'BILLING_ISSUER_TAX_NUMBER issuer string tenant',
      'BILLING_ISSUER_SIREN issuer string tenant',
      'BILLING_ISSUER_ADDRESS_LINE1 issuer string tenant',
      'BILLING_ISSUER_POSTAL_CODE issuer string tenant',
      'BILLING_ISSUER_CITY issuer string tenant',
      'BILLING_ISSUER_COUNTRY issuer string tenant DE',
      'BILLING_ISSUER_EMAIL issuer email tenant',
      'BILLING_ISSUER_CONTACT_NAME issuer string tenant',
      'BILLING_ISSUER_CONTACT_PHONE issuer string tenant',
      'BILLING_ISSUER_BANK issuer string tenant',
      'BILLING_ISSUER_IBAN issuer string tenant',
      'BILLING_ISSUER_BIC issuer string tenant',
      'BILLING_DEFAULT_LANGUAGE documents enum tenant en',
      'BILLING_DOCUMENT_LOGO documents image tenant',
      'BILLING_DOCUMENT_BRAND_COLOR documents color tenant #32a852',
      'BILLING_FRONTEND_URL links url global',
      'TENANT_FRONTEND_URLS links list global',
      'SEARCH_REINDEX_INTERVAL background_jobs duration global 15m true',
      'DOCUMENT_PLATFORM_KEY_ROTATION_DAYS documents integer tenant 30 3650 365',
      'DOCUMENT_SIGNER_KEY_VALIDITY_DAYS documents integer tenant 30 3650 730',
      'BILLING_DEFAULT_CURRENCY documents enum tenant EUR',
      'BILLING_TAX_RATE_STANDARD tax number tenant 100 19',
      'BILLING_TAX_RATE_REDUCED tax number tenant 100 7',
      'BILLING_OSS_REGISTERED tax boolean tenant false',
      'BILLING_OSS_THRESHOLD_EUR tax number tenant 10000',
      'BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT tax boolean tenant false',
      'BILLING_ACCOUNTING_FX_SOURCE accounting enum global ecb',
      'BILLING_ACCOUNTING_ECB_RATES_URL accounting url global',
      'BILLING_ACCOUNTING_FX_CRON accounting cron global 30 16 * * 1-5 true',
      'DOCUMENT_DEFAULT_EXPIRY_DAYS documents integer tenant 1 365 30',
      'DOCUMENT_REMINDER_FIRST_DAYS documents integer tenant 1 90 3',
      'DOCUMENT_REMINDER_INTERVAL_DAYS documents integer tenant 1 90 5',
      'DOCUMENT_ALLOW_PAPER_DEFAULT documents boolean tenant false',
      'DOCUMENT_SIGNING_CONSENT_TEXT documents text tenant',
      'DOCUMENT_SIGNING_CONSENT_TEXT_EN documents text tenant',
      'DOCUMENT_SIGNING_CONSENT_TEXT_DE documents text tenant',
      'DOCUMENT_SIGNING_CODE_TTL_MINUTES documents integer tenant 5 60 15',
      'BILLING_DEFAULT_POSTAL_PROVIDER postal string tenant pingen',
      'BILLING_POSTAL_COVER_PAGE postal boolean tenant true',
      'BILLING_POSTAL_ADDRESS_POSITION postal enum tenant left',
      'BILLING_SPOOLER_RETENTION_DAYS files integer global 1 365 7',
      'SPOOLER_COORDINATOR_INTERVAL background_jobs duration global 60000 true',
    ]);
  });

  it('do not use the name of a job twice', () => {
    const names = [...BILLING_JOBS, ...AREAS.flatMap(({ queueJobs = [] }) => queueJobs)].map(({ name }) => name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(['document-reminders', 'document-expiration', 'document-completion']));
    expect(names).toContain('stored-files.backfill');
    expect(names).toContain('accounting-fx-rates');
    expect(names).toContain('vat-id-validation');
    expect(names).toContain('search-reindex');
    expect(names).toContain('spooler');
    expect(names).toEqual(expect.arrayContaining(['email-deliver', 'webhook-deliver', 'webhook-delivery-retention']));
  });

  it('name their webhook events in the API description', () => {
    const spec = readFileSync(
      join(__dirname, '../../../../libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml'),
      'utf8',
    );
    const [, documented] = /\n {4}DecabillWebhookEventType:\n([\s\S]*?)\n {4}\w+:/.exec(spec) ?? [];
    const events = AREAS.flatMap(({ events = [] }) => events)
      .filter(({ webhook }) => webhook)
      .map(({ type }) => type);

    expect(events).toEqual([
      'file.created',
      'setting.updated',
      'setting.deleted',
      'search.reindex.started',
      'search.reindex.completed',
      'search.reindex.failed',
      'search.document.sync_failed',
      'vat_id.validation_succeeded',
      'vat_id.validation_failed',
      'vat_id.validation_pending',
      'vat_id.validation_unavailable',
      'oss.threshold_exceeded',
      'customer_profile.created',
      'customer_profile.updated',
      'customer_profile.deleted',
      'customer_profile.custom_data_added',
      'customer_profile.custom_data_updated',
      'customer_profile.custom_data_deleted',
      'customer_trust.level_changed',
      'supplier_profile.created',
      'supplier_profile.updated',
      'supplier_profile.deleted',
      'supplier_profile.custom_data_added',
      'supplier_profile.custom_data_updated',
      'supplier_profile.custom_data_deleted',
      'supplier_trust.level_changed',
      'employee_profile.created',
      'employee_profile.updated',
      'employee_profile.deleted',
      'employee_profile.custom_data_added',
      'employee_profile.custom_data_updated',
      'employee_profile.custom_data_deleted',
      'employee_trust.level_changed',
      'customer_reference.created',
      'customer_reference.updated',
      'customer_reference.deleted',
      'reference_document.uploaded',
      'reference_document.deleted',
      'document.created',
      'document.updated',
      'document.sent',
      'document.completed',
      'document.declined',
      'document.voided',
      'document.expired',
      'document.deleted',
      'document.delivered',
      'document.party.invited',
      'document.party.viewed',
      'document.party.signed',
      'document.party.declined',
      'document_template.version_published',
      'document_building_block.version_published',
      'letter.submitted',
      'letter.sent',
      'letter.delivered',
      'letter.undeliverable',
      'letter.action_required',
      'letter.canceled',
      'spool_job.completed',
      'spool_job.failed',
      'spool_job.canceled',
    ]);
    expect(events.filter((type) => !`${documented}\n`.includes(`- ${type}\n`))).toEqual([]);
  });
});
