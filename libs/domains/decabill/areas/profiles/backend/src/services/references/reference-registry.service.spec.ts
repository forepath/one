import { BadRequestException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import { REFERENCES_LIVE } from '../../constants/profiles-live.constants';

import { ReferenceRegistryService } from './reference-registry.service';

describe('ReferenceRegistryService', () => {
  const references = { findByValue: jest.fn(), countOfCustomer: jest.fn(), create: jest.fn(), update: jest.fn() };
  const auditLog = { log: jest.fn() };
  const events = { publish: jest.fn() };
  const live = { changed: jest.fn() };
  const service = new ReferenceRegistryService(references as never, auditLog as never, events as never, live as never);
  const order = { kind: 'order', value: 'PO-1' } as const;
  const actor = { userId: 'u1', isAdmin: false };

  beforeEach(() => {
    jest.resetAllMocks();
    references.findByValue.mockResolvedValue(null);
    references.countOfCustomer.mockResolvedValue(0);
    references.create.mockImplementation(async (fields) => ({ id: 'r1', ...fields }));
  });

  it('adds, records and announces a new reference', async () => {
    await expect(service.getOrCreate('u1', order, actor, { issuedOn: '2026-12-10' })).resolves.toMatchObject({
      id: 'r1',
      userId: 'u1',
      value: 'PO-1',
      issuedOn: '2026-12-10',
      createdByUserId: 'u1',
      createdByAdmin: false,
    });
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'customer_reference.create', userId: 'u1' }),
    );
    expect(events.publish).toHaveBeenCalledWith('customer_reference.created', {
      customerReference: expect.objectContaining({ id: 'r1', value: 'PO-1' }),
    });
  });

  it('only adds missing details to a known reference', async () => {
    references.findByValue.mockResolvedValue({ id: 'r1', userId: 'u1', ...order, label: 'Framework order' });

    await expect(
      service.getOrCreate('u1', order, actor, { label: 'Other', issuedOn: '2026-12-10' }),
    ).resolves.toMatchObject({ label: 'Framework order', issuedOn: '2026-12-10' });
    expect(references.update).toHaveBeenCalledWith('r1', { issuedOn: '2026-12-10' });
    expect(live.changed).toHaveBeenCalledWith(REFERENCES_LIVE, { id: 'r1', action: 'updated', userIds: ['u1'] });

    references.update.mockClear();
    await service.getOrCreate('u1', order, actor);
    expect(references.update).not.toHaveBeenCalled();
    expect(references.create).not.toHaveBeenCalled();
  });

  it('limits the references of a customer', async () => {
    references.countOfCustomer.mockResolvedValue(1000);

    await expect(service.getOrCreate('u1', order, actor)).rejects.toThrow(BadRequestException);
    expect(references.create).not.toHaveBeenCalled();
  });

  it('uses the reference that somebody else added at the same time', async () => {
    references.create.mockRejectedValue(new QueryFailedError('INSERT', [], { code: '23505' } as never));
    references.findByValue.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'raced' });

    await expect(service.getOrCreate('u1', order, actor)).resolves.toEqual({ id: 'raced' });

    references.create.mockRejectedValue(new Error('down'));
    await expect(service.getOrCreate('u1', order, actor)).rejects.toThrow('down');
  });

  it('does not fail because of an event', () => {
    events.publish.mockImplementation(() => {
      throw new Error('down');
    });

    expect(() => service.publish('deleted', { id: 'r1' } as never)).not.toThrow();
  });
});
