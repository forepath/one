import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Document management and e-signatures.
 *
 * - `billing_document_number_sequences`: DOC (per year), TPL and BLK counters per number scope.
 * - `billing_document_building_blocks` / `_versions`: reusable multi-language text blocks and their published versions.
 * - `billing_document_templates` / `_versions`: multi-language templates and their published versions (archived
 *   specimen PDF + definition JSON per language).
 * - `billing_documents`: single-language signable documents; `billing_document_parties`, `billing_document_fields`,
 *   `billing_document_signatures` (permanent signing evidence), `billing_document_events` (append-only log),
 *   `billing_document_links` (business objects) and `billing_external_signers` (identities without an account).
 */
export class AddDocumentsAndSignatures1799720000000 implements MigrationInterface {
  name = 'AddDocumentsAndSignatures1799720000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_number_sequences" (
        "scope_key" varchar(64) NOT NULL,
        "kind" varchar(8) NOT NULL,
        "year" int NOT NULL,
        "last_value" int NOT NULL DEFAULT 0,
        CONSTRAINT "PK_billing_document_number_sequences" PRIMARY KEY ("scope_key", "kind", "year")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_building_blocks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "number" varchar(32) NOT NULL,
        "number_scope" varchar(64) NULL,
        "name" varchar(200) NOT NULL,
        "category" varchar(100) NULL,
        "locked" boolean NOT NULL DEFAULT true,
        "draft_content" jsonb NOT NULL,
        "current_version_id" uuid NULL,
        "current_version" int NOT NULL DEFAULT 0,
        "has_unpublished_changes" boolean NOT NULL DEFAULT true,
        "created_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "archived_at" timestamptz NULL,
        CONSTRAINT "PK_billing_document_building_blocks" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_document_building_blocks_tenant" ON "billing_document_building_blocks" ("tenant_id", "archived_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_building_block_versions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "block_id" uuid NOT NULL,
        "version" int NOT NULL,
        "content" jsonb NOT NULL,
        "published_by_user_id" uuid NULL,
        "published_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_document_building_block_versions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_document_building_block_versions_block" FOREIGN KEY ("block_id")
          REFERENCES "billing_document_building_blocks" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_document_building_block_versions" ON "billing_document_building_block_versions" ("block_id", "version")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_templates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "number" varchar(32) NOT NULL,
        "number_scope" varchar(64) NULL,
        "name" varchar(200) NOT NULL,
        "description" varchar(1000) NULL,
        "draft_definition" jsonb NOT NULL,
        "current_version_id" uuid NULL,
        "current_version" int NOT NULL DEFAULT 0,
        "has_unpublished_changes" boolean NOT NULL DEFAULT true,
        "created_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "archived_at" timestamptz NULL,
        CONSTRAINT "PK_billing_document_templates" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_document_templates_tenant" ON "billing_document_templates" ("tenant_id", "archived_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_template_versions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "template_id" uuid NOT NULL,
        "version" int NOT NULL,
        "definition" jsonb NOT NULL,
        "building_block_versions" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "artifacts" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "published_by_user_id" uuid NULL,
        "published_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_document_template_versions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_document_template_versions_template" FOREIGN KEY ("template_id")
          REFERENCES "billing_document_templates" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_document_template_versions" ON "billing_document_template_versions" ("template_id", "version")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_documents" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "number" varchar(32) NOT NULL,
        "number_scope" varchar(64) NULL,
        "title" varchar(200) NOT NULL,
        "language" varchar(8) NOT NULL,
        "status" varchar(16) NOT NULL DEFAULT 'draft',
        "source" varchar(16) NOT NULL DEFAULT 'editor',
        "template_id" uuid NULL,
        "template_version_id" uuid NULL,
        "definition" jsonb NOT NULL,
        "frozen_definition" jsonb NULL,
        "message" varchar(2000) NULL,
        "content_storage_key" varchar(512) NULL,
        "content_stored_file_id" uuid NULL,
        "content_sha256" varchar(64) NULL,
        "content_page_count" int NULL,
        "final_storage_key" varchar(512) NULL,
        "final_stored_file_id" uuid NULL,
        "final_sha256" varchar(64) NULL,
        "expires_at" timestamptz NULL,
        "reminder_first_days" int NULL,
        "reminder_interval_days" int NULL,
        "next_reminder_at" timestamptz NULL,
        "allow_paper" boolean NOT NULL DEFAULT false,
        "shared_with_customer" boolean NOT NULL DEFAULT false,
        "customer_user_id" uuid NULL,
        "sent_at" timestamptz NULL,
        "delivered_at" timestamptz NULL,
        "delivered_via" varchar(16) NULL,
        "completion_claimed_at" timestamptz NULL,
        "completed_at" timestamptz NULL,
        "declined_at" timestamptz NULL,
        "voided_at" timestamptz NULL,
        "void_reason" varchar(1000) NULL,
        "expired_at" timestamptz NULL,
        "created_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_documents" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_documents_tenant_status" ON "billing_documents" ("tenant_id", "status")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_documents_number" ON "billing_documents" ("tenant_id", "number")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_documents_customer" ON "billing_documents" ("tenant_id", "customer_user_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_parties" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "document_id" uuid NOT NULL,
        "role_key" varchar(32) NULL,
        "kind" varchar(16) NOT NULL,
        "action" varchar(8) NOT NULL DEFAULT 'sign',
        "user_id" uuid NULL,
        "external_signer_id" uuid NULL,
        "name" varchar(200) NOT NULL,
        "email" varchar(255) NOT NULL,
        "company" varchar(200) NULL,
        "address_lines" jsonb NULL,
        "signing_order" int NOT NULL DEFAULT 1,
        "status" varchar(16) NOT NULL DEFAULT 'pending',
        "invited_at" timestamptz NULL,
        "last_reminded_at" timestamptz NULL,
        "viewed_at" timestamptz NULL,
        "signed_at" timestamptz NULL,
        "declined_at" timestamptz NULL,
        "decline_reason" varchar(1000) NULL,
        "method" varchar(16) NULL,
        "access_token_hash" varchar(64) NULL,
        "access_token_expires_at" timestamptz NULL,
        "otp_code" text NULL,
        "otp_expires_at" timestamptz NULL,
        "otp_failed_attempts" int NOT NULL DEFAULT 0,
        "confirmation_token_hash" varchar(64) NULL,
        "confirmation_expires_at" timestamptz NULL,
        "confirmation_method" varchar(16) NULL,
        "replaced_by_party_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_document_parties" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_document_parties_document" FOREIGN KEY ("document_id")
          REFERENCES "billing_documents" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_document_parties_document" ON "billing_document_parties" ("document_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_document_parties_user" ON "billing_document_parties" ("tenant_id", "user_id", "status")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_document_parties_token" ON "billing_document_parties" ("access_token_hash") WHERE "access_token_hash" IS NOT NULL`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_fields" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "document_id" uuid NOT NULL,
        "field_key" varchar(64) NOT NULL,
        "type" varchar(16) NOT NULL,
        "role_key" varchar(32) NOT NULL,
        "required" boolean NOT NULL DEFAULT true,
        "block_id" varchar(40) NOT NULL,
        "areas" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "value" varchar(1000) NULL,
        "filled_at" timestamptz NULL,
        CONSTRAINT "PK_billing_document_fields" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_document_fields_document" FOREIGN KEY ("document_id")
          REFERENCES "billing_documents" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_document_fields_key" ON "billing_document_fields" ("document_id", "field_key")`,
    );
    // Evidence outlives nothing it references by cascade: documents with signatures are never deleted (only drafts).
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_signatures" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "document_id" uuid NOT NULL,
        "party_id" uuid NOT NULL,
        "signing_key_id" uuid NOT NULL,
        "certificate_serial" varchar(64) NOT NULL,
        "key_fingerprint" varchar(80) NOT NULL,
        "content_sha256" varchar(64) NOT NULL,
        "signed_hash" varchar(64) NOT NULL,
        "detached_signature" text NOT NULL,
        "signature_image_stored_file_id" uuid NULL,
        "signature_image_storage_key" varchar(512) NULL,
        "initials_image_stored_file_id" uuid NULL,
        "initials_image_storage_key" varchar(512) NULL,
        "signer_name" varchar(200) NOT NULL,
        "signer_email" varchar(255) NOT NULL,
        "location" varchar(200) NULL,
        "time_zone" varchar(64) NOT NULL,
        "ip_address" varchar(64) NULL,
        "user_agent" varchar(512) NULL,
        "auth_method" varchar(24) NOT NULL,
        "consent_text" text NOT NULL,
        "consent_version" varchar(64) NOT NULL,
        "method" varchar(16) NOT NULL,
        "paper_scan_stored_file_id" uuid NULL,
        "paper_scan_storage_key" varchar(512) NULL,
        "uploaded_by_user_id" uuid NULL,
        "signed_at" timestamptz NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_document_signatures" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_document_signatures_document" FOREIGN KEY ("document_id")
          REFERENCES "billing_documents" ("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_document_signatures_document" ON "billing_document_signatures" ("document_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_document_signatures_party" ON "billing_document_signatures" ("party_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "document_id" uuid NOT NULL,
        "party_id" uuid NULL,
        "type" varchar(24) NOT NULL,
        "actor_user_id" uuid NULL,
        "ip_address" varchar(64) NULL,
        "user_agent" varchar(512) NULL,
        "details" jsonb NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_document_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_document_events_document" FOREIGN KEY ("document_id")
          REFERENCES "billing_documents" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_document_events_document" ON "billing_document_events" ("document_id", "created_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_document_links" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "document_id" uuid NOT NULL,
        "link_type" varchar(32) NOT NULL,
        "target_id" uuid NOT NULL,
        "created_by_user_id" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_document_links" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_document_links_document" FOREIGN KEY ("document_id")
          REFERENCES "billing_documents" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_document_links" ON "billing_document_links" ("document_id", "link_type", "target_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_document_links_target" ON "billing_document_links" ("tenant_id", "link_type", "target_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_external_signers" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL,
        "email" varchar(255) NOT NULL,
        "name" varchar(200) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_external_signers" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_external_signers_email" ON "billing_external_signers" ("tenant_id", "email")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'billing_external_signers',
      'billing_document_links',
      'billing_document_events',
      'billing_document_signatures',
      'billing_document_fields',
      'billing_document_parties',
      'billing_documents',
      'billing_document_template_versions',
      'billing_document_templates',
      'billing_document_building_block_versions',
      'billing_document_building_blocks',
      'billing_document_number_sequences',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}
