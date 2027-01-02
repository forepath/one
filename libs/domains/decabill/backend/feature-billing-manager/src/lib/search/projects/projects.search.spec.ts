import type { DataSource } from 'typeorm';

import { createSqlDataSource, readIndexSql, readQuickSearchSql } from '../testing/search-sql.testing';

import { projectQuickSearchSources } from './projects.quick-search';
import { projectIndexSources } from './projects.search';

describe('search for projects', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('fills the index with these records', async () => {
    await expect(readIndexSql(dataSource, projectIndexSources(dataSource))).resolves.toMatchInlineSnapshot(`
      {
        "milestones": "SELECT "milestone"."id" AS "milestone_id", "milestone"."project_id" AS "milestone_project_id", "milestone"."name" AS "milestone_name", "milestone"."description" AS "milestone_description", "milestone"."target_date" AS "milestone_target_date", "milestone"."sort_order" AS "milestone_sort_order", "milestone"."locked_at" AS "milestone_locked_at", "milestone"."created_at" AS "milestone_created_at", "milestone"."updated_at" AS "milestone_updated_at" FROM "billing_project_milestones" "milestone" INNER JOIN "billing_projects" "project" ON "project"."id" = "milestone"."project_id"  INNER JOIN "users" "user" ON "user"."id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "milestone"."created_at" ASC",
        "projects": "SELECT "project"."id" AS "project_id", "project"."user_id" AS "project_user_id", "project"."name" AS "project_name", "project"."description" AS "project_description", "project"."status" AS "project_status", "project"."hourly_rate_net" AS "project_hourly_rate_net", "project"."pricing_model" AS "project_pricing_model", "project"."price_limit_net" AS "project_price_limit_net", "project"."billed_amount_net" AS "project_billed_amount_net", "project"."target_hours" AS "project_target_hours", "project"."currency" AS "project_currency", "project"."billing_currency" AS "project_billing_currency", "project"."billing_fx_rate" AS "project_billing_fx_rate", "project"."billing_fx_rate_date" AS "project_billing_fx_rate_date", "project"."travel_price_per_km_net" AS "project_travel_price_per_km_net", "project"."travel_price_per_hour_net" AS "project_travel_price_per_hour_net", "project"."customer_order_reference" AS "project_customer_order_reference", "project"."customer_order_date" AS "project_customer_order_date", "project"."customer_contract_reference" AS "project_customer_contract_reference", "project"."customer_project_reference" AS "project_customer_project_reference", "project"."buyer_reference" AS "project_buyer_reference", "project"."created_at" AS "project_created_at", "project"."updated_at" AS "project_updated_at" FROM "billing_projects" "project" INNER JOIN "users" "user" ON "user"."id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "project"."created_at" ASC",
        "tickets": "SELECT "ticket"."id" AS "ticket_id", "ticket"."project_id" AS "ticket_project_id", "ticket"."milestone_id" AS "ticket_milestone_id", "ticket"."parent_id" AS "ticket_parent_id", "ticket"."title" AS "ticket_title", "ticket"."content" AS "ticket_content", "ticket"."long_sha" AS "ticket_long_sha", "ticket"."priority" AS "ticket_priority", "ticket"."status" AS "ticket_status", "ticket"."locked" AS "ticket_locked", "ticket"."created_by_user_id" AS "ticket_created_by_user_id", "ticket"."created_at" AS "ticket_created_at", "ticket"."updated_at" AS "ticket_updated_at" FROM "billing_project_tickets" "ticket" INNER JOIN "billing_projects" "project" ON "project"."id" = "ticket"."project_id"  INNER JOIN "users" "user" ON "user"."id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "ticket"."created_at" ASC",
        "time-entries": "SELECT "entry"."id" AS "entry_id", "entry"."project_id" AS "entry_project_id", "entry"."ticket_id" AS "entry_ticket_id", "entry"."recorded_by_user_id" AS "entry_recorded_by_user_id", "entry"."employee_user_id" AS "entry_employee_user_id", "entry"."cost_rate_net" AS "entry_cost_rate_net", "entry"."cost_currency" AS "entry_cost_currency", "entry"."duration_minutes" AS "entry_duration_minutes", "entry"."description" AS "entry_description", "entry"."started_at" AS "entry_started_at", "entry"."ended_at" AS "entry_ended_at", "entry"."recorded_at" AS "entry_recorded_at", "entry"."invoice_id" AS "entry_invoice_id", "entry"."billed_at" AS "entry_billed_at", "entry"."created_at" AS "entry_created_at" FROM "billing_project_time_entries" "entry" INNER JOIN "billing_projects" "project" ON "project"."id" = "entry"."project_id"  INNER JOIN "users" "user" ON "user"."id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "entry"."created_at" ASC",
      }
    `);
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, projectQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin milestones": {
          "looksIn": "child.name",
          "sql": "SELECT "child"."id" AS "id", "child"."name" AS "title", "project"."name" AS "subtitle", "project"."id" AS "parentId" FROM "billing_project_milestones" "child" INNER JOIN "billing_projects" "project" ON "project"."id" = "child"."project_id"  INNER JOIN "users" "user" ON "user"."id" = "project"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "child"."updated_at" DESC",
        },
        "admin projects": {
          "looksIn": "project.name, project.customer_order_reference",
          "sql": "SELECT "project"."id" AS "id", "project"."name" AS "title", COALESCE(NULLIF(TRIM("customer"."company"), ''), NULLIF(TRIM(CONCAT_WS(' ', "customer"."first_name", "customer"."last_name")), '')) AS "subtitle" FROM "billing_projects" "project" INNER JOIN "users" "user" ON "user"."id" = "project"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "project"."updated_at" DESC",
        },
        "admin tickets": {
          "looksIn": "child.title, child.long_sha",
          "sql": "SELECT "child"."id" AS "id", "child"."title" AS "title", "project"."name" AS "subtitle", "project"."id" AS "parentId" FROM "billing_project_tickets" "child" INNER JOIN "billing_projects" "project" ON "project"."id" = "child"."project_id"  INNER JOIN "users" "user" ON "user"."id" = "project"."user_id"  LEFT JOIN "billing_customer_profiles" "customer" ON "customer"."user_id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' ORDER BY "child"."updated_at" DESC",
        },
        "customer milestones": {
          "looksIn": "child.name",
          "sql": "SELECT "child"."id" AS "id", "child"."name" AS "title", "project"."name" AS "subtitle", "project"."id" AS "parentId" FROM "billing_project_milestones" "child" INNER JOIN "billing_projects" "project" ON "project"."id" = "child"."project_id"  INNER JOIN "users" "user" ON "user"."id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' AND "project"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "child"."updated_at" DESC",
        },
        "customer projects": {
          "looksIn": "project.name, project.customer_order_reference",
          "sql": "SELECT "project"."id" AS "id", "project"."name" AS "title", "project"."customer_order_reference" AS "subtitle" FROM "billing_projects" "project" INNER JOIN "users" "user" ON "user"."id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' AND "project"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "project"."updated_at" DESC",
        },
        "customer tickets": {
          "looksIn": "child.title, child.long_sha",
          "sql": "SELECT "child"."id" AS "id", "child"."title" AS "title", "project"."name" AS "subtitle", "project"."id" AS "parentId" FROM "billing_project_tickets" "child" INNER JOIN "billing_projects" "project" ON "project"."id" = "child"."project_id"  INNER JOIN "users" "user" ON "user"."id" = "project"."user_id" WHERE "user"."tenant_id" = 'tenant-a' AND "project"."user_id" = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY "child"."updated_at" DESC",
        },
      }
    `);
  });
});
