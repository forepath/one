import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * `opencode_config_sync_targets.unavailable_models`: whitelisted `provider/model` refs the worker's OpenCode did not
 * offer after the last successful sync (e.g. models deprecated in the models.dev catalog, which OpenCode drops even
 * when they are whitelisted). Lets the console explain why an allowed model is missing from the model list.
 */
export class AddUnavailableModelsToOpencodeSyncTargets1795500000000 implements MigrationInterface {
  name = 'AddUnavailableModelsToOpencodeSyncTargets1795500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('opencode_config_sync_targets', 'unavailable_models')) {
      return;
    }

    await queryRunner.addColumn(
      'opencode_config_sync_targets',
      new TableColumn({ name: 'unavailable_models', type: 'jsonb', isNullable: true }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('opencode_config_sync_targets', 'unavailable_models')) {
      await queryRunner.dropColumn('opencode_config_sync_targets', 'unavailable_models');
    }
  }
}
