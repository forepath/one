import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { userQuickSearchSources } from './users.quick-search';
import { userIndexSources } from './users.search';

describe('search for users', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, userIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "users": "SELECT "UserEntity"."id" AS "UserEntity_id", "UserEntity"."tenant_id" AS "UserEntity_tenant_id", "UserEntity"."email" AS "UserEntity_email", "UserEntity"."password_hash" AS "UserEntity_password_hash", "UserEntity"."role" AS "UserEntity_role", "UserEntity"."email_confirmed_at" AS "UserEntity_email_confirmed_at", "UserEntity"."locked_at" AS "UserEntity_locked_at", "UserEntity"."token_version" AS "UserEntity_token_version", "UserEntity"."email_confirmation_token" AS "UserEntity_email_confirmation_token", "UserEntity"."email_confirmation_token_expires_at" AS "UserEntity_email_confirmation_token_expires_at", "UserEntity"."password_reset_token" AS "UserEntity_password_reset_token", "UserEntity"."password_reset_token_expires_at" AS "UserEntity_password_reset_token_expires_at", "UserEntity"."external_provider" AS "UserEntity_external_provider", "UserEntity"."external_subject" AS "UserEntity_external_subject", "UserEntity"."totp_secret" AS "UserEntity_totp_secret", "UserEntity"."totp_enabled_at" AS "UserEntity_totp_enabled_at", "UserEntity"."totp_last_used_step" AS "UserEntity_totp_last_used_step", "UserEntity"."webauthn_user_handle" AS "UserEntity_webauthn_user_handle", "UserEntity"."email_2fa_enabled_at" AS "UserEntity_email_2fa_enabled_at", "UserEntity"."login_2fa_email_token" AS "UserEntity_login_2fa_email_token", "UserEntity"."login_2fa_email_token_expires_at" AS "UserEntity_login_2fa_email_token_expires_at", "UserEntity"."billing_day_of_month" AS "UserEntity_billing_day_of_month", "UserEntity"."created_at" AS "UserEntity_created_at", "UserEntity"."updated_at" AS "UserEntity_updated_at" FROM "users" "UserEntity" WHERE (("UserEntity"."tenant_id" = 'tenant-a')) ORDER BY "UserEntity"."created_at" ASC LIMIT 100 OFFSET 200",
      }
    `);
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, userQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin users": {
          "looksIn": "account.email",
          "sql": "SELECT "account"."id" AS "id", "account"."email" AS "title", "profile"."id" AS "parentId", "profile"."customer_number" AS "subtitle" FROM "users" "account" LEFT JOIN "billing_customer_profiles" "profile" ON "profile"."user_id" = "account"."id" WHERE "account"."tenant_id" = 'tenant-a' ORDER BY "account"."created_at" DESC",
        },
      }
    `);
  });
});
