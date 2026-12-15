import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Node agents register their self-signed listener certificate (not only its fingerprint): listener probes use it as
 * the only trust anchor, so TLS validation stays on. Agents send it again on their next connect.
 */
export class AddNodeAgentListenerCertificate1799000000000 implements MigrationInterface {
  name = 'AddNodeAgentListenerCertificate1799000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_node_agents" ADD COLUMN IF NOT EXISTS "listener_certificate" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "billing_node_agents" DROP COLUMN IF EXISTS "listener_certificate"`);
  }
}
