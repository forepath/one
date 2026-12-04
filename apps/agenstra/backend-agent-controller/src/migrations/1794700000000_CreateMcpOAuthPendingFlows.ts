import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pending interactive MCP OAuth flows (one per workspace / agent / MCP server). The public OAuth callback consumes
 * the row once and checks the echoed `state` (stored hashed) and the RFC 9207 `iss` origin before handing the code to
 * OpenCode. Rows of deleted workspaces go with them.
 */
export class CreateMcpOAuthPendingFlows1794700000000 implements MigrationInterface {
  name = 'CreateMcpOAuthPendingFlows1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "mcp_oauth_pending_flows" (
        "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
        "client_id" UUID NOT NULL,
        "agent_id" UUID NOT NULL,
        "server_name" VARCHAR(255) NOT NULL,
        "state_hash" VARCHAR(64) NOT NULL,
        "issuer_origin" VARCHAR(2048) NOT NULL,
        "expires_at" TIMESTAMPTZ NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mcp_oauth_pending_flows_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_mcp_oauth_pending_flows_client_id" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mcp_oauth_pending_flows_target_unique" ON "mcp_oauth_pending_flows" ("client_id", "agent_id", "server_name")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_mcp_oauth_pending_flows_expires_at" ON "mcp_oauth_pending_flows" ("expires_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_mcp_oauth_pending_flows_expires_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_mcp_oauth_pending_flows_target_unique"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mcp_oauth_pending_flows"`);
  }
}
