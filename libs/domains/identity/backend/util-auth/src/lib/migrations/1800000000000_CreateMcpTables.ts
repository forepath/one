import { MigrationInterface, QueryRunner } from 'typeorm';

/** Settings (one row per tenant) and activity log of the remote MCP server. */
export class CreateMcpTables1800000000000 implements MigrationInterface {
  name = 'CreateMcpTables1800000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "mcp_settings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "enabled" boolean NOT NULL DEFAULT true,
        "allow_read" boolean NOT NULL DEFAULT true,
        "allow_write" boolean NOT NULL DEFAULT true,
        "allow_delete" boolean NOT NULL DEFAULT true,
        "disabled_areas" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "disabled_operations" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "updated_by_user_id" uuid,
        "created_at" timestamp NOT NULL DEFAULT now(),
        "updated_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mcp_settings" PRIMARY KEY ("id"),
        CONSTRAINT "FK_mcp_settings_updated_by_user_id" FOREIGN KEY ("updated_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_mcp_settings_tenant_id" ON "mcp_settings" ("tenant_id")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "mcp_activity" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "token_id" uuid NOT NULL,
        "operation" varchar(200) NOT NULL,
        "access" varchar(16) NOT NULL,
        "area" varchar(100) NOT NULL,
        "outcome" varchar(16) NOT NULL,
        "status_code" integer,
        "duration_ms" integer NOT NULL DEFAULT 0,
        "created_at" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mcp_activity" PRIMARY KEY ("id"),
        CONSTRAINT "FK_mcp_activity_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_mcp_activity_tenant_created" ON "mcp_activity" ("tenant_id", "created_at")`,
    );
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_mcp_activity_user_id" ON "mcp_activity" ("user_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "mcp_activity"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mcp_settings"`);
  }
}
