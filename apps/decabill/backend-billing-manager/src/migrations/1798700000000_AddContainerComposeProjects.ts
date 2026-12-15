import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Container Manager compose projects: the compose file and `.env` last applied through the console (both encrypted at
 * rest), the project directory on the host and whether the Container Manager created it.
 */
export class AddContainerComposeProjects1798700000000 implements MigrationInterface {
  name = 'AddContainerComposeProjects1798700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_container_compose_projects" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "subscription_item_id" uuid NOT NULL,
        "name" character varying(63) NOT NULL,
        "directory" character varying(512) NOT NULL,
        "managed" boolean NOT NULL DEFAULT false,
        "compose_yaml" text NOT NULL,
        "env_file" text,
        "last_deployed_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_container_compose_projects" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_container_compose_projects_item" FOREIGN KEY ("subscription_item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_container_compose_projects_item_name" ON "billing_container_compose_projects" ("subscription_item_id", "name")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_container_compose_projects"`);
  }
}
