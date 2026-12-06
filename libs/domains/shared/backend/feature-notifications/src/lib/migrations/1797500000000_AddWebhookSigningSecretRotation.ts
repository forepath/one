import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddWebhookSigningSecretRotation1797500000000 implements MigrationInterface {
  name = 'AddWebhookSigningSecretRotation1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumns('webhook_endpoints', [
      new TableColumn({
        name: 'previous_signing_secret',
        type: 'text',
        isNullable: true,
      }),
      new TableColumn({
        name: 'previous_signing_secret_expires_at',
        type: 'timestamptz',
        isNullable: true,
      }),
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('webhook_endpoints', 'previous_signing_secret_expires_at');
    await queryRunner.dropColumn('webhook_endpoints', 'previous_signing_secret');
  }
}
