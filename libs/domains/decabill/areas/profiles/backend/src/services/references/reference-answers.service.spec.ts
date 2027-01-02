import { ReferenceAnswersService } from './reference-answers.service';

describe('ReferenceAnswersService', () => {
  const contributions = { listUsedReferences: jest.fn() };
  const files = { listFiles: jest.fn(), deleteFiles: jest.fn() };
  const service = new ReferenceAnswersService(contributions as never, files);
  const reference = (id: string, userId: string, value: string): never =>
    ({ id, userId, kind: 'order', value, createdByAdmin: false }) as never;

  beforeEach(() => jest.resetAllMocks());

  it('asks nobody about nothing', async () => {
    await expect(service.toItems([])).resolves.toEqual([]);
    expect(files.listFiles).not.toHaveBeenCalled();
  });

  it('adds the files, and protects those of references in final documents', async () => {
    files.listFiles.mockResolvedValue([
      { id: 'f1', ownerId: 'r1', fileName: 'po.pdf' },
      { id: 'f2', ownerId: 'r2', fileName: 'other.pdf' },
    ]);
    contributions.listUsedReferences.mockImplementation(async (userId: string) =>
      userId === 'u1' ? [{ kind: 'order', value: 'po-1' }] : [],
    );

    const items = await service.toItems([reference('r1', 'u1', 'PO-1'), reference('r2', 'u2', 'PO-1')]);

    expect(items).toMatchObject([
      { id: 'r1', inUse: true, documents: [{ id: 'f1', ownerType: 'customer_reference', deletable: false }] },
      { id: 'r2', inUse: false, documents: [{ id: 'f2', deletable: true }] },
    ]);
    expect(files.listFiles).toHaveBeenCalledWith(['r1', 'r2']);
  });
});
