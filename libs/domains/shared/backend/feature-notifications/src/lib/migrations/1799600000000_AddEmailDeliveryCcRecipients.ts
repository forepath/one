import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/** Carbon-copy recipients of an email delivery (encrypted at rest like `recipient`). */
export class AddEmailDeliveryCcRecipients1799600000000 implements MigrationInterface {
  name = 'AddEmailDeliveryCcRecipients1799600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'email_deliveries',
      new TableColumn({
        name: 'cc_recipients',
        type: 'text',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('email_deliveries', 'cc_recipients');
  }
}
