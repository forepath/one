import { getMetadataArgsStorage } from 'typeorm';

import { ProvisioningReferenceEntity } from './provisioning-reference.entity';

describe('ProvisioningReferenceEntity', () => {
  const columns = getMetadataArgsStorage().columns.filter(({ target }) => target === ProvisioningReferenceEntity);
  const optionsOf = (property: string) => columns.find(({ propertyName }) => propertyName === property)?.options;

  it('uses the columns of the table', () => {
    expect(columns.map(({ options }) => options.name)).toEqual([
      'id',
      'client_id',
      'provider_type',
      'server_id',
      'server_name',
      'public_ip',
      'private_ip',
      'provider_metadata',
      'created_at',
      'updated_at',
    ]);
  });

  it('encrypts what the cloud says about the server', () => {
    const before = process.env['ENCRYPTION_KEY'];

    process.env['ENCRYPTION_KEY'] = Buffer.alloc(32, 1).toString('base64');

    const transformer = optionsOf('providerMetadata')?.transformer as {
      to(v: string): string;
      from(v: string): string;
    };
    const stored = transformer.to('{"region":"x1"}');

    expect(stored).not.toContain('region');
    expect(transformer.from(stored)).toBe('{"region":"x1"}');

    if (before === undefined) delete process.env['ENCRYPTION_KEY'];
    else process.env['ENCRYPTION_KEY'] = before;
  });
});
