import { DnsRecordCleanupService } from './dns-record-cleanup.service';

const ZONE = { id: 'zone-1', name: 'example.org', providerType: 'mock', providerZoneRef: 'ref-1' } as never;
const RECORD = { id: 'r1', type: 'A', name: 'www.example.org' };
const CREATED = { recordId: 'r1', recordType: 'A', name: 'www.example.org' };

describe('DnsRecordCleanupService', () => {
  const provider = {
    isConfigured: jest.fn(),
    listRecords: jest.fn(),
    getRecord: jest.fn(),
    deleteRecord: jest.fn(),
  };
  const cleanups = { add: jest.fn() };
  const service = new DnsRecordCleanupService(
    { requireProviderOrNull: () => provider, providerForZone: async () => provider } as never,
    cleanups as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    provider.isConfigured.mockReturnValue(true);
  });

  it('removes everything at and below a subdomain, nothing else', async () => {
    provider.listRecords.mockResolvedValue([
      { id: 'r1', name: 'acme.example.org' },
      { id: 'r2', name: 'www.acme.example.org' },
      { id: 'r3', name: 'evilacme.example.org' },
    ]);

    await service.purgeSubdomainRecords(ZONE, 'acme.example.org');

    expect(provider.deleteRecord.mock.calls.map(([, id]) => id)).toEqual(['r1', 'r2']);
  });

  it('does nothing without credentials', async () => {
    provider.isConfigured.mockReturnValue(false);
    await service.purgeSubdomainRecords(ZONE, 'acme.example.org');

    expect(provider.listRecords).not.toHaveBeenCalled();
  });

  it('only deletes a record that is still the one that was created', async () => {
    provider.getRecord.mockResolvedValueOnce(RECORD).mockResolvedValueOnce({ ...RECORD, type: 'AAAA' });
    await service.deleteUnchangedRecord(ZONE, CREATED);
    await service.deleteUnchangedRecord(ZONE, CREATED);

    expect(provider.deleteRecord).toHaveBeenCalledTimes(1);
  });

  it('notes what it could not remove', async () => {
    const row = { ...CREATED, grant: { zone: ZONE } } as never;

    provider.getRecord.mockRejectedValue(new Error('rejected'));
    await service.purgeOwnedRecords([row, { ...CREATED } as never]);

    expect(cleanups.add).toHaveBeenCalledTimes(1);
    expect(cleanups.add).toHaveBeenCalledWith('zone-1', row);
  });
});
