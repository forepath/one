import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { documentQuickSearchSources } from './documents.quick-search';
import { documentIndexSources } from './documents.search';

describe('search for documents', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, documentIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "document-building-blocks": "SELECT "DocumentBuildingBlockEntity"."id" AS "DocumentBuildingBlockEntity_id", "DocumentBuildingBlockEntity"."tenant_id" AS "DocumentBuildingBlockEntity_tenant_id", "DocumentBuildingBlockEntity"."number" AS "DocumentBuildingBlockEntity_number", "DocumentBuildingBlockEntity"."number_scope" AS "DocumentBuildingBlockEntity_number_scope", "DocumentBuildingBlockEntity"."name" AS "DocumentBuildingBlockEntity_name", "DocumentBuildingBlockEntity"."category" AS "DocumentBuildingBlockEntity_category", "DocumentBuildingBlockEntity"."locked" AS "DocumentBuildingBlockEntity_locked", "DocumentBuildingBlockEntity"."draft_content" AS "DocumentBuildingBlockEntity_draft_content", "DocumentBuildingBlockEntity"."current_version_id" AS "DocumentBuildingBlockEntity_current_version_id", "DocumentBuildingBlockEntity"."current_version" AS "DocumentBuildingBlockEntity_current_version", "DocumentBuildingBlockEntity"."has_unpublished_changes" AS "DocumentBuildingBlockEntity_has_unpublished_changes", "DocumentBuildingBlockEntity"."created_by_user_id" AS "DocumentBuildingBlockEntity_created_by_user_id", "DocumentBuildingBlockEntity"."created_at" AS "DocumentBuildingBlockEntity_created_at", "DocumentBuildingBlockEntity"."updated_at" AS "DocumentBuildingBlockEntity_updated_at", "DocumentBuildingBlockEntity"."archived_at" AS "DocumentBuildingBlockEntity_archived_at" FROM "billing_document_building_blocks" "DocumentBuildingBlockEntity" WHERE (("DocumentBuildingBlockEntity"."tenant_id" = 'tenant-a')) ORDER BY "DocumentBuildingBlockEntity"."created_at" ASC LIMIT 100 OFFSET 200",
        "document-templates": "SELECT "DocumentTemplateEntity"."id" AS "DocumentTemplateEntity_id", "DocumentTemplateEntity"."tenant_id" AS "DocumentTemplateEntity_tenant_id", "DocumentTemplateEntity"."number" AS "DocumentTemplateEntity_number", "DocumentTemplateEntity"."number_scope" AS "DocumentTemplateEntity_number_scope", "DocumentTemplateEntity"."name" AS "DocumentTemplateEntity_name", "DocumentTemplateEntity"."description" AS "DocumentTemplateEntity_description", "DocumentTemplateEntity"."draft_definition" AS "DocumentTemplateEntity_draft_definition", "DocumentTemplateEntity"."current_version_id" AS "DocumentTemplateEntity_current_version_id", "DocumentTemplateEntity"."current_version" AS "DocumentTemplateEntity_current_version", "DocumentTemplateEntity"."has_unpublished_changes" AS "DocumentTemplateEntity_has_unpublished_changes", "DocumentTemplateEntity"."created_by_user_id" AS "DocumentTemplateEntity_created_by_user_id", "DocumentTemplateEntity"."created_at" AS "DocumentTemplateEntity_created_at", "DocumentTemplateEntity"."updated_at" AS "DocumentTemplateEntity_updated_at", "DocumentTemplateEntity"."archived_at" AS "DocumentTemplateEntity_archived_at" FROM "billing_document_templates" "DocumentTemplateEntity" WHERE (("DocumentTemplateEntity"."tenant_id" = 'tenant-a')) ORDER BY "DocumentTemplateEntity"."created_at" ASC LIMIT 100 OFFSET 200",
        "documents": "SELECT "DocumentEntity"."id" AS "DocumentEntity_id", "DocumentEntity"."tenant_id" AS "DocumentEntity_tenant_id", "DocumentEntity"."number" AS "DocumentEntity_number", "DocumentEntity"."number_scope" AS "DocumentEntity_number_scope", "DocumentEntity"."title" AS "DocumentEntity_title", "DocumentEntity"."language" AS "DocumentEntity_language", "DocumentEntity"."status" AS "DocumentEntity_status", "DocumentEntity"."source" AS "DocumentEntity_source", "DocumentEntity"."template_id" AS "DocumentEntity_template_id", "DocumentEntity"."template_version_id" AS "DocumentEntity_template_version_id", "DocumentEntity"."definition" AS "DocumentEntity_definition", "DocumentEntity"."frozen_definition" AS "DocumentEntity_frozen_definition", "DocumentEntity"."message" AS "DocumentEntity_message", "DocumentEntity"."content_storage_key" AS "DocumentEntity_content_storage_key", "DocumentEntity"."content_stored_file_id" AS "DocumentEntity_content_stored_file_id", "DocumentEntity"."content_sha256" AS "DocumentEntity_content_sha256", "DocumentEntity"."content_page_count" AS "DocumentEntity_content_page_count", "DocumentEntity"."final_storage_key" AS "DocumentEntity_final_storage_key", "DocumentEntity"."final_stored_file_id" AS "DocumentEntity_final_stored_file_id", "DocumentEntity"."final_sha256" AS "DocumentEntity_final_sha256", "DocumentEntity"."expires_at" AS "DocumentEntity_expires_at", "DocumentEntity"."reminder_first_days" AS "DocumentEntity_reminder_first_days", "DocumentEntity"."reminder_interval_days" AS "DocumentEntity_reminder_interval_days", "DocumentEntity"."next_reminder_at" AS "DocumentEntity_next_reminder_at", "DocumentEntity"."allow_paper" AS "DocumentEntity_allow_paper", "DocumentEntity"."shared_with_customer" AS "DocumentEntity_shared_with_customer", "DocumentEntity"."customer_user_id" AS "DocumentEntity_customer_user_id", "DocumentEntity"."sent_at" AS "DocumentEntity_sent_at", "DocumentEntity"."delivered_at" AS "DocumentEntity_delivered_at", "DocumentEntity"."delivered_via" AS "DocumentEntity_delivered_via", "DocumentEntity"."completion_claimed_at" AS "DocumentEntity_completion_claimed_at", "DocumentEntity"."completed_at" AS "DocumentEntity_completed_at", "DocumentEntity"."declined_at" AS "DocumentEntity_declined_at", "DocumentEntity"."voided_at" AS "DocumentEntity_voided_at", "DocumentEntity"."void_reason" AS "DocumentEntity_void_reason", "DocumentEntity"."expired_at" AS "DocumentEntity_expired_at", "DocumentEntity"."created_by_user_id" AS "DocumentEntity_created_by_user_id", "DocumentEntity"."created_at" AS "DocumentEntity_created_at", "DocumentEntity"."updated_at" AS "DocumentEntity_updated_at" FROM "billing_documents" "DocumentEntity" WHERE (("DocumentEntity"."tenant_id" = 'tenant-a')) ORDER BY "DocumentEntity"."created_at" ASC LIMIT 100 OFFSET 200",
      }
    `);
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, documentQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin document-building-blocks": {
          "looksIn": "entry.name, entry.number",
          "sql": "SELECT "entry"."id" AS "id", "entry"."name" AS "title", "entry"."number" AS "subtitle", "entry"."number" AS "number", "entry"."number" AS "subtitle", "entry"."number" AS "number" FROM "billing_document_building_blocks" "entry" WHERE "entry"."tenant_id" = 'tenant-a' AND "entry"."archived_at" IS NULL ORDER BY "entry"."updated_at" DESC",
        },
        "admin document-templates": {
          "looksIn": "entry.name, entry.number",
          "sql": "SELECT "entry"."id" AS "id", "entry"."name" AS "title", "entry"."number" AS "subtitle", "entry"."number" AS "number", "entry"."number" AS "subtitle", "entry"."number" AS "number" FROM "billing_document_templates" "entry" WHERE "entry"."tenant_id" = 'tenant-a' AND "entry"."archived_at" IS NULL ORDER BY "entry"."updated_at" DESC",
        },
        "admin documents": {
          "looksIn": "document.title, document.number",
          "sql": "SELECT "document"."id" AS "id", "document"."title" AS "title", "document"."number" AS "subtitle", "document"."number" AS "number", "document"."number" AS "subtitle", "document"."number" AS "number" FROM "billing_documents" "document" WHERE "document"."tenant_id" = 'tenant-a' ORDER BY "document"."created_at" DESC",
        },
        "customer documents": {
          "looksIn": "document.title, document.number",
          "sql": "SELECT "document"."id" AS "id", "document"."title" AS "title", "document"."number" AS "subtitle", "document"."number" AS "number", "document"."number" AS "subtitle", "document"."number" AS "number" FROM "billing_documents" "document" WHERE "document"."tenant_id" = 'tenant-a' AND "document"."status" <> 'draft' AND (EXISTS (
                      SELECT 1 FROM billing_document_parties party
                      WHERE party.document_id = document.id
                        AND party.tenant_id = document.tenant_id
                        AND party.user_id = 'aaaaaaaa-0000-4000-8000-000000000001'
                        AND party.kind = 'customer'
                        AND (
                          (party.action = 'sign' AND party.status NOT IN ('pending', 'replaced'))
                          OR (party.action = 'cc' AND "document"."status" = 'completed')
                        )
                    ) OR ("document"."shared_with_customer" = true AND "document"."customer_user_id" = 'aaaaaaaa-0000-4000-8000-000000000001')) ORDER BY "document"."created_at" DESC",
        },
      }
    `);
  });
});
