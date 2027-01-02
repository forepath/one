import { CustomerReferenceKind } from '@decabill/profiles-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import type { CustomerReferenceEntity } from '../../entities/customer-reference.entity';
import { CustomerReferencesRepository } from '../../repositories/customer-references.repository';
import { RoutingChangeNoticesService } from '../routing-change-notices.service';

import { CustomerReferencesService } from './customer-references.service';
import { ReferenceAnswersService } from './reference-answers.service';
import { ReferenceRegistryService } from './reference-registry.service';

function entity(overrides: Partial<CustomerReferenceEntity> = {}): CustomerReferenceEntity {
  return {
    id: 'ref-1',
    tenantId: 'default',
    userId: 'user-1',
    kind: CustomerReferenceKind.ORDER,
    value: 'PO-1',
    issuedOn: null,
    validUntil: null,
    label: null,
    createdByAdmin: false,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  } as CustomerReferenceEntity;
}

describe('CustomerReferencesService', () => {
  let qb: Record<string, jest.Mock>;
  let referenceRepo: Record<string, jest.Mock>;
  const files = { listFiles: jest.fn(), deleteFiles: jest.fn() };
  const routingEmails = { send: jest.fn() };
  const contributions = { listUsedReferences: jest.fn() };
  const profiles = { findOrderReferenceRule: jest.fn() };
  let usersRepository: { findByIdForTenant: jest.Mock };
  let auditLog: { log: jest.Mock };
  let publisher: { publish: jest.Mock };
  let service: CustomerReferencesService;

  beforeEach(() => {
    jest.resetAllMocks();
    files.listFiles.mockResolvedValue([]);
    contributions.listUsedReferences.mockResolvedValue([]);
    qb = {};

    for (const method of ['where', 'andWhere', 'orderBy', 'addOrderBy', 'take', 'skip']) {
      qb[method] = jest.fn().mockReturnValue(qb);
    }

    qb.getOne = jest.fn().mockResolvedValue(null);
    qb.getMany = jest.fn().mockResolvedValue([]);
    qb.getManyAndCount = jest.fn().mockResolvedValue([[], 0]);
    referenceRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      count: jest.fn().mockResolvedValue(0),
      findOne: jest.fn().mockResolvedValue(entity()),
      create: jest.fn((row) => row),
      save: jest.fn(async (row) => ({ ...entity(), ...row, id: 'ref-new' })),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const repository = new CustomerReferencesRepository(
      Object.assign(referenceRepo, {
        manager: {
          transaction: async (work: (manager: unknown) => Promise<void>) =>
            await work({ getRepository: () => referenceRepo }),
        },
      }) as never,
    );

    usersRepository = { findByIdForTenant: jest.fn().mockResolvedValue({ id: 'user-1' }) };
    auditLog = { log: jest.fn() };
    publisher = { publish: jest.fn() };
    service = new CustomerReferencesService(
      repository,
      profiles as never,
      new ReferenceRegistryService(repository, auditLog as never, publisher as never, { changed: jest.fn() } as never),
      new ReferenceAnswersService(contributions as never, files),
      contributions as never,
      new RoutingChangeNoticesService(routingEmails as never),
      usersRepository as never,
      files,
    );
  });

  const run = <T>(fn: () => Promise<T>) => runWithTenantId('default', fn);

  it('registers a new reference and publishes it', async () => {
    referenceRepo.findOne.mockResolvedValue(entity({ id: 'ref-new', value: 'PO 4711' }));

    const result = await run(() =>
      service.create(
        'user-1',
        { kind: CustomerReferenceKind.ORDER, value: '  PO   4711 ', issuedOn: '2026-12-10' },
        { userId: 'user-1', isAdmin: false },
      ),
    );

    expect(referenceRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'default', userId: 'user-1', value: 'PO 4711', issuedOn: '2026-12-10' }),
    );
    expect(result.id).toBe('ref-new');
    expect(publisher.publish).toHaveBeenCalledWith(
      'customer_reference.created',
      expect.objectContaining({ customerReference: expect.objectContaining({ value: 'PO 4711' }) }),
    );
  });

  it('returns a known value (case-insensitive lookup) and only fills missing details', async () => {
    const existing = entity({ value: 'PO-1', label: 'Framework order' });

    qb.getOne.mockResolvedValue(existing);

    await run(() =>
      service.create(
        'user-1',
        { kind: CustomerReferenceKind.ORDER, value: 'po-1', issuedOn: '2026-12-10', label: 'Other' },
        { userId: 'user-1', isAdmin: false },
      ),
    );

    expect(referenceRepo.save).not.toHaveBeenCalled();
    expect(referenceRepo.update).toHaveBeenCalledWith({ id: 'ref-1' }, { issuedOn: '2026-12-10' });
    expect(qb.andWhere).toHaveBeenCalledWith('lower(ref.value) = lower(:value)', { value: 'po-1' });
  });

  describe('notification route', () => {
    it('stores a route on a new reference and returns it', async () => {
      referenceRepo.findOne.mockResolvedValue(
        entity({ id: 'ref-new', notificationRoute: { email: 'po@example.com', cc: ['buyer@example.com'] } }),
      );

      const response = await run(() =>
        service.create(
          'user-1',
          {
            kind: CustomerReferenceKind.ORDER,
            value: 'PO-9',
            notificationRoute: { email: ' po@example.com ', cc: ['buyer@example.com', 'PO@example.com'] },
          },
          { userId: 'user-1', isAdmin: false },
        ),
      );

      expect(referenceRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ notificationRoute: { email: 'po@example.com', cc: ['buyer@example.com'] } }),
      );
      expect(response.notificationRoute).toEqual({ email: 'po@example.com', cc: ['buyer@example.com'] });
    });

    it('updates and clears the route; the audit log records only whether a route is set', async () => {
      qb.getOne.mockResolvedValue(entity());

      await run(() =>
        service.update(
          'user-1',
          'ref-1',
          { notificationRoute: { email: 'ap@example.com', cc: [] } },
          { userId: 'admin-1', isAdmin: true },
        ),
      );

      expect(referenceRepo.update).toHaveBeenCalledWith(
        { id: 'ref-1' },
        { notificationRoute: { email: 'ap@example.com', cc: [] } },
      );
      expect(JSON.stringify(auditLog.log.mock.calls[0][0])).not.toContain('ap@example.com');
      expect(auditLog.log.mock.calls[0][0].context.changes.notificationRoute).toEqual({ from: false, to: true });
      expect(JSON.stringify(publisher.publish.mock.calls)).not.toContain('ap@example.com');

      await run(() =>
        service.update('user-1', 'ref-1', { notificationRoute: null }, { userId: 'user-1', isAdmin: false }),
      );

      expect(referenceRepo.update).toHaveBeenLastCalledWith({ id: 'ref-1' }, { notificationRoute: null });
    });

    it('sends a security notice (profile email, reference named) when the route changes, not when it stays', async () => {
      referenceRepo.findOne.mockResolvedValue(entity({ notificationRoute: { email: 'ap@example.com', cc: [] } }));

      await run(() =>
        service.update(
          'user-1',
          'ref-1',
          { notificationRoute: { email: 'AP@example.com', cc: [] } },
          { userId: 'user-1', isAdmin: false },
        ),
      );
      expect(routingEmails.send).not.toHaveBeenCalled();

      await run(() =>
        service.update(
          'user-1',
          'ref-1',
          { notificationRoute: { email: 'other@example.com', cc: [] } },
          { userId: 'user-1', isAdmin: false },
        ),
      );
      expect(routingEmails.send).toHaveBeenCalledWith('user-1', ['invoicing', 'payments'], null, 'PO-1');
    });

    it('refuses carbon copies without a recipient', async () => {
      qb.getOne.mockResolvedValue(entity());

      await expect(
        run(() =>
          service.update(
            'user-1',
            'ref-1',
            { notificationRoute: { email: '', cc: ['a@example.com'] } },
            { userId: 'user-1', isAdmin: false },
          ),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(referenceRepo.update).not.toHaveBeenCalled();
    });
  });

  it('uses the concurrently registered row when the unique index rejects the insert', async () => {
    const raced = entity({ id: 'ref-raced' });

    qb.getOne.mockResolvedValueOnce(null).mockResolvedValueOnce(raced);
    referenceRepo.save.mockRejectedValue(new QueryFailedError('INSERT', [], { code: '23505' } as never));

    await run(() =>
      service.registerSnapshot('user-1', { customerOrderReference: 'PO-1' }, { userId: 'user-1', isAdmin: false }),
    );

    expect(qb.getOne).toHaveBeenCalledTimes(2);
  });

  it('caps the number of references per customer', async () => {
    referenceRepo.count.mockResolvedValue(1000);

    await expect(
      run(() =>
        service.create(
          'user-1',
          { kind: CustomerReferenceKind.ORDER, value: 'PO-9' },
          { userId: 'user-1', isAdmin: false },
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(referenceRepo.save).not.toHaveBeenCalled();
  });

  it('rejects an empty value', async () => {
    await expect(
      run(() =>
        service.create(
          'user-1',
          { kind: CustomerReferenceKind.ORDER, value: '   ' },
          { userId: 'user-1', isAdmin: false },
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only finds references of the given customer and tenant', async () => {
    referenceRepo.findOne.mockResolvedValue(null);

    await expect(run(() => service.get('user-2', 'ref-1'))).rejects.toBeInstanceOf(NotFoundException);
    expect(referenceRepo.findOne).toHaveBeenCalledWith({
      where: { id: 'ref-1', userId: 'user-2', tenantId: 'default' },
    });
  });

  it('refuses to delete a reference used by a final document', async () => {
    contributions.listUsedReferences.mockResolvedValue([{ kind: 'order', value: 'po-1' }]);

    await expect(
      run(() => service.delete('user-1', 'ref-1', { userId: 'user-1', isAdmin: false })),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(referenceRepo.delete).not.toHaveBeenCalled();
  });

  it('deletes an unused reference with its documents', async () => {
    await run(() => service.delete('user-1', 'ref-1', { userId: 'user-1', isAdmin: false }));

    expect(files.deleteFiles).toHaveBeenCalledWith('ref-1', expect.any(Object));
    expect(referenceRepo.delete).toHaveBeenCalledWith({ id: 'ref-1' });
    expect(publisher.publish).toHaveBeenCalledWith('customer_reference.deleted', expect.any(Object));
  });

  it('marks references in use in list responses', async () => {
    qb.getManyAndCount.mockResolvedValue([[entity(), entity({ id: 'ref-2', value: 'PO-2' })], 2]);
    contributions.listUsedReferences.mockResolvedValue([{ kind: 'order', value: 'po-2' }]);

    const result = await run(() => service.list('user-1'));

    expect(result.items.map((item) => [item.id, item.inUse])).toEqual([
      ['ref-1', false],
      ['ref-2', true],
    ]);
  });

  it('rejects unknown kinds in list filters', async () => {
    await expect(run(() => service.list('user-1', { kind: 'secret' }))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('names the files of references for electronic invoices, or none after an error', async () => {
    qb.getMany.mockResolvedValue([entity()]);
    files.listFiles.mockResolvedValue([{ id: 'f1', ownerId: 'ref-1', fileName: 'po.pdf' }]);

    const document = { userId: 'user-1', customerOrderReference: 'PO-1' };

    await expect(run(() => service.supportingDocumentsFor(document))).resolves.toEqual([
      { id: 'f1', description: 'po.pdf' },
    ]);

    qb.getMany.mockRejectedValue(new Error('down'));
    await expect(run(() => service.supportingDocumentsFor(document))).resolves.toEqual([]);
  });

  it('only lets staff reach customers of its tenant', async () => {
    await expect(service.assertCustomerInTenant('user-1')).resolves.toBeUndefined();

    usersRepository.findByIdForTenant.mockResolvedValue(null);
    await expect(service.assertCustomerInTenant('user-2')).rejects.toBeInstanceOf(NotFoundException);
    await expect(run(() => service.getOwnerId('ref-1'))).resolves.toBe('user-1');
  });

  describe('assertOrderReferenceForCustomer', () => {
    it('passes with an order reference or when the profile does not require one', async () => {
      await expect(service.assertOrderReferenceForCustomer('user-1', { customerOrderReference: 'PO' })).resolves.toBe(
        undefined,
      );
      expect(profiles.findOrderReferenceRule).not.toHaveBeenCalled();

      profiles.findOrderReferenceRule.mockResolvedValue({ required: false, standing: null });
      await expect(service.assertOrderReferenceForCustomer('user-1', null)).resolves.toBe(undefined);
    });

    it('accepts the standing order reference and rejects orders without any', async () => {
      profiles.findOrderReferenceRule.mockResolvedValue({ required: true, standing: 'FRAME-2026' });
      await expect(service.assertOrderReferenceForCustomer('user-1', {})).resolves.toBe(undefined);

      profiles.findOrderReferenceRule.mockResolvedValue({ required: true, standing: null });
      await expect(service.assertOrderReferenceForCustomer('user-1', {})).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
