import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { ExternalSignerEntity } from '../entities/external-signer.entity';
import { createRecordedDatabase, type RecordedDatabase } from '../testing/documents-database.testing';

import { ExternalSignersRepository } from './external-signers.repository';

describe('ExternalSignersRepository', () => {
  let database: RecordedDatabase;
  let repository: ExternalSignersRepository;
  const inTenant = <T>(work: () => Promise<T>): Promise<T> => runWithTenantId('tenant-1', work);

  beforeEach(async () => {
    database = await createRecordedDatabase();
    repository = new ExternalSignersRepository(database.dataSource.getRepository(ExternalSignerEntity));
  });

  const answerSigner = (name: string): void =>
    database.answer(
      'SELECT',
      database.rowsOf(ExternalSignerEntity, 'ExternalSignerEntity', [{ id: 's1', email: 'ada@example.com', name }]),
    );

  it('creates a person once per address', async () => {
    await inTenant(() => repository.getOrCreate(' Ada@Example.com ', ' '));

    const insert = database.queries.find(({ sql }) => sql.startsWith('INSERT'));

    expect(insert?.parameters).toEqual(expect.arrayContaining(['tenant-1', 'ada@example.com']));
    expect(insert?.parameters.filter((value) => value === 'ada@example.com')).toHaveLength(2);
  });

  it('keeps a known person and takes over a new name', async () => {
    answerSigner('Ada');
    await expect(inTenant(() => repository.getOrCreate('ada@example.com', 'Ada'))).resolves.toMatchObject({ id: 's1' });
    expect(database.queries).toHaveLength(1);

    answerSigner('Ada');
    answerSigner('Ada');
    await expect(inTenant(() => repository.getOrCreate('ada@example.com', ' Ada L. '))).resolves.toMatchObject({
      id: 's1',
      name: 'Ada L.',
    });
  });

  it('takes the person that somebody else created at the same time', async () => {
    database.answer('SELECT', []);
    database.answer('INSERT', new Error('duplicate key'));
    answerSigner('Ada');

    await expect(inTenant(() => repository.getOrCreate('ada@example.com', 'Ada'))).resolves.toMatchObject({ id: 's1' });

    database.answer('INSERT', new Error('no connection'));
    await expect(inTenant(() => repository.getOrCreate('ada@example.com', 'Ada'))).rejects.toThrow('no connection');
    await expect(inTenant(() => repository.findById('s2'))).resolves.toBeNull();
  });
});
