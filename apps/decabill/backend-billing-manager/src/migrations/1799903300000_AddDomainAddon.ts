import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Domain add-on: domains of customers at registrars, their contacts (personal data stored AES-256-GCM encrypted,
 * application side), paid registrar calls and price lists; stored lifecycle events of add-on modules.
 */
export class AddDomainAddon1799903300000 implements MigrationInterface {
  name = 'AddDomainAddon1799903300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_service_lifecycle_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "module_key" character varying(64) NOT NULL,
        "type" character varying(32) NOT NULL,
        "dedupe_key" character varying(255) NOT NULL,
        "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "attempts" integer NOT NULL DEFAULT 0,
        "last_error" character varying(500),
        "next_attempt_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "processed_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_service_lifecycle_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_service_lifecycle_events_subscription" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_service_lifecycle_events_key" ON "billing_service_lifecycle_events" ("tenant_id", "dedupe_key")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_service_lifecycle_events_open" ON "billing_service_lifecycle_events" ("tenant_id", "next_attempt_at") WHERE "processed_at" IS NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_domain_contacts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "label" character varying(100) NOT NULL,
        "data" text NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_domain_contacts" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_domain_contacts_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_domain_contacts_user" ON "billing_domain_contacts" ("tenant_id", "user_id")`,
    );

    // Deleted with the subscription only when an order is taken back; ended subscriptions stay.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_domains" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "subscription_id" uuid NOT NULL,
        "subscription_item_id" uuid NOT NULL,
        "name" character varying(253) NOT NULL,
        "tld" character varying(63) NOT NULL,
        "provider_id" character varying(64) NOT NULL,
        "customer_cloud_account_id" uuid,
        "action" character varying(16) NOT NULL,
        "status" character varying(20) NOT NULL DEFAULT 'ordered',
        "error_code" character varying(40),
        "activated_at" TIMESTAMP WITH TIME ZONE,
        "expires_at" TIMESTAMP WITH TIME ZONE,
        "owner_contact_id" uuid,
        "admin_contact_id" uuid,
        "tech_contact_id" uuid,
        "billing_contact_id" uuid,
        "nameserver_mode" character varying(16) NOT NULL DEFAULT 'zone',
        "nameservers" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "dns_zone_id" uuid,
        "customer_dns_account_id" uuid,
        "zone_state" character varying(16) NOT NULL DEFAULT 'pending',
        "transfer_lock" boolean,
        "privacy" boolean,
        "auto_renew" boolean,
        "ds_records" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "owner_verification_pending" boolean NOT NULL DEFAULT false,
        "auth_code" text,
        "renewed_until" TIMESTAMP WITH TIME ZONE,
        "renewed_at" TIMESTAMP WITH TIME ZONE,
        "contract_ended_at" TIMESTAMP WITH TIME ZONE,
        "expiry_notified_for" TIMESTAMP WITH TIME ZONE,
        "missing_since" TIMESTAMP WITH TIME ZONE,
        "next_check_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "last_synced_at" TIMESTAMP WITH TIME ZONE,
        "locked_until" TIMESTAMP WITH TIME ZONE,
        "ended_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_domains" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_domains_subscription" FOREIGN KEY ("subscription_id")
          REFERENCES "billing_subscriptions" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_domains_zone" FOREIGN KEY ("dns_zone_id")
          REFERENCES "billing_dns_zones" ("id") ON DELETE SET NULL
      )
    `);

    // A contact cannot disappear while a domain uses it; ended domains let go of theirs.
    for (const role of ['owner', 'admin', 'tech', 'billing']) {
      await queryRunner.query(
        `ALTER TABLE "billing_domains" ADD CONSTRAINT "FK_billing_domains_${role}_contact"
          FOREIGN KEY ("${role}_contact_id") REFERENCES "billing_domain_contacts" ("id") ON DELETE SET NULL`,
      );
    }

    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_domains_name" ON "billing_domains" ("tenant_id", "name") WHERE "status" <> 'ended'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_domains_subscription" ON "billing_domains" ("subscription_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_domains_user" ON "billing_domains" ("tenant_id", "user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_domain_operations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "domain_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "dedupe_key" character varying(64) NOT NULL,
        "status" character varying(16) NOT NULL,
        "error_code" character varying(40),
        "actor_user_id" uuid,
        "attempts" integer NOT NULL DEFAULT 1,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_domain_operations" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_domain_operations_domain" FOREIGN KEY ("domain_id")
          REFERENCES "billing_domains" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_domain_operations_key" ON "billing_domain_operations" ("domain_id", "dedupe_key")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "ix_billing_domain_operations_tenant" ON "billing_domain_operations" ("tenant_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_domain_tlds" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "provider_id" character varying(64) NOT NULL,
        "tld" character varying(63) NOT NULL,
        "currency" character varying(3) NOT NULL,
        "register_price" numeric(12,4),
        "renew_price" numeric(12,4),
        "transfer_price" numeric(12,4),
        "capabilities" jsonb NOT NULL,
        "contact_fields" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "PK_billing_domain_tlds" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_domain_tlds" ON "billing_domain_tlds" ("tenant_id", "provider_id", "tld")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_domain_registrar_states" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "provider_id" character varying(64) NOT NULL,
        "balance" numeric(14,2),
        "currency" character varying(3),
        "balance_low" boolean NOT NULL DEFAULT false,
        "error_code" character varying(40),
        "checked_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "PK_billing_domain_registrar_states" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_domain_registrar_states" ON "billing_domain_registrar_states" ("tenant_id", "provider_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'billing_domain_registrar_states',
      'billing_domain_tlds',
      'billing_domain_operations',
      'billing_domains',
      'billing_domain_contacts',
      'billing_service_lifecycle_events',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}
