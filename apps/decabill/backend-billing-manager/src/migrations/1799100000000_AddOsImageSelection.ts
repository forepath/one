import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * AES-256-GCM transformer mirroring the encrypt-snapshot migrations so this migration can read and write the
 * encrypted `config_snapshot` column. Kept inline (non-exported) so TypeORM does not treat it as a migration.
 */
function createAes256GcmTransformer(): {
  to(plain: string): string;
  from(stored: string): string;
} {
  const envKeyB64 = process.env.ENCRYPTION_KEY;
  let key: Buffer;

  if (envKeyB64 && envKeyB64.length > 0) {
    key = Buffer.from(envKeyB64, 'base64');

    if (key.length !== 32) {
      throw new Error('ENCRYPTION_KEY must decode to 32 bytes (AES-256).');
    }
  } else {
    key = Buffer.alloc(32, 0x11);
  }

  return {
    to(plain: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();

      return `${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
    },
    from(stored: string): string {
      const parts = stored.split(':');

      if (parts.length !== 3) {
        return stored;
      }

      const [ivB64, tagB64, dataB64] = parts;
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));

      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));

      return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
    },
  };
}

function getRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];

  return ((result as { rows?: unknown[] }).rows ?? []) as T[];
}

function parseJsonObject(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);

    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

interface ProvisionedItemRow {
  id: string;
  snapshot: string;
  service_type_provider: string | null;
}

/** Image every server was created from before this feature, per provider (provider-specific reference). */
const LEGACY_IMAGE_REF_BY_PROVIDER: Record<string, string> = {
  hetzner: 'ubuntu-22.04',
  'digital-ocean': 'ubuntu-22-04-x64',
};
const LEGACY_OS_IMAGE = 'ubuntu-22.04';

/**
 * Customer OS image selection: plan flag + allow-list, script and addon compatibility lists, and a backfill of the
 * image on already provisioned subscription items (Ubuntu 22.04 was the hardcoded image before this feature).
 */
export class AddOsImageSelection1799100000000 implements MigrationInterface {
  name = 'AddOsImageSelection1799100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "billing_service_plans"
      ADD COLUMN "allow_customer_os_image_selection" boolean NOT NULL DEFAULT false
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_service_plans"
      ADD COLUMN "allowed_os_images" jsonb NOT NULL DEFAULT '[]'::jsonb
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_scripts"
      ADD COLUMN "compatible_os_images" jsonb NOT NULL DEFAULT '[]'::jsonb
    `);
    await queryRunner.query(`
      ALTER TABLE "billing_addons"
      ADD COLUMN "compatible_os_images" jsonb NOT NULL DEFAULT '[]'::jsonb
    `);
    await this.backfillProvisionedItems(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.removeSnapshotImageKeys(queryRunner);
    await queryRunner.query(`ALTER TABLE "billing_addons" DROP COLUMN "compatible_os_images"`);
    await queryRunner.query(`ALTER TABLE "billing_scripts" DROP COLUMN "compatible_os_images"`);
    await queryRunner.query(`ALTER TABLE "billing_service_plans" DROP COLUMN "allowed_os_images"`);
    await queryRunner.query(`ALTER TABLE "billing_service_plans" DROP COLUMN "allow_customer_os_image_selection"`);
  }

  private async backfillProvisionedItems(queryRunner: QueryRunner): Promise<void> {
    const gcm = createAes256GcmTransformer();
    const rows = getRows<ProvisionedItemRow>(
      await queryRunner.query(`
        SELECT item.id, item.config_snapshot AS snapshot, service_type.provider AS service_type_provider
        FROM billing_subscription_items AS item
        LEFT JOIN billing_service_types AS service_type ON service_type.id = item.service_type_id
        WHERE item.provider_reference IS NOT NULL AND item.config_snapshot IS NOT NULL
      `),
    );

    for (const row of rows) {
      const config = parseJsonObject(gcm.from(row.snapshot));

      if (!config || typeof config['osImage'] === 'string') {
        continue;
      }

      const snapshotProvider = typeof config['provider'] === 'string' ? config['provider'].trim() : '';
      const provider = snapshotProvider || row.service_type_provider?.trim() || '';
      const providerRef = LEGACY_IMAGE_REF_BY_PROVIDER[provider];

      if (!providerRef) {
        continue;
      }

      const next = { ...config, osImage: LEGACY_OS_IMAGE, osImageProviderRef: providerRef };

      await queryRunner.query(`UPDATE billing_subscription_items SET config_snapshot = $1 WHERE id = $2`, [
        gcm.to(JSON.stringify(next)),
        row.id,
      ]);
    }
  }

  private async removeSnapshotImageKeys(queryRunner: QueryRunner): Promise<void> {
    const gcm = createAes256GcmTransformer();
    const rows = getRows<{ id: string; snapshot: string }>(
      await queryRunner.query(
        `SELECT id, config_snapshot AS snapshot FROM billing_subscription_items WHERE config_snapshot IS NOT NULL`,
      ),
    );

    for (const row of rows) {
      const config = parseJsonObject(gcm.from(row.snapshot));

      if (!config || (!('osImage' in config) && !('osImageProviderRef' in config))) {
        continue;
      }

      const next = { ...config };

      delete next['osImage'];
      delete next['osImageProviderRef'];

      await queryRunner.query(`UPDATE billing_subscription_items SET config_snapshot = $1 WHERE id = $2`, [
        gcm.to(JSON.stringify(next)),
        row.id,
      ]);
    }
  }
}
