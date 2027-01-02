import { CollectionCaseOutcome } from '@forepath/decabill/backend/util-contributor-host';
import { Logger } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { SettlementType } from '../../constants/settlement.constants';
import { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import { DocumentSettlementService } from '../../services/document-settlement.service';
import { CollectionProviderFactory } from '../collection-providers/collection-provider.factory';
import { CollectionCaseStatus } from '../constants/collection.constants';
import { DunningStatus } from '../constants/dunning.constants';

import { CollectionService } from './collection.service';

/** An invoice of 1,000 EUR in dunning, with in-memory rows and the real settlement service. */
class CollectionWorld {
  readonly invoice: any = {
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'I-1',
    currency: 'EUR',
    status: InvoiceStatus.OVERDUE,
    totalGross: 1000,
    balanceDue: 1000,
    dueDate: '2027-01-01',
  };
  readonly dunningCase: any = { id: 'dun-1', status: DunningStatus.ACTIVE };
  notices: any[] = [{ id: 'n-1', deadline: '2027-02-01', pdfStorageKey: 'key' }];
  case: any = null;
  readonly settlements: any[] = [];
  readonly events: any[] = [];
  readonly published: string[] = [];
  readonly commission = jest.fn();
  readonly dunning = {
    registerCollectionHandover: jest.fn(),
    markInCollection: jest.fn(async () => {
      this.dunningCase.status = DunningStatus.IN_COLLECTION;
    }),
    evaluateSuspension: jest.fn(),
    ensurePdf: jest.fn(async () => undefined),
    afterCollectionClosed: jest.fn(async () => undefined),
  };
  readonly provider: any = {
    getType: () => 'agency',
    getDisplayName: () => 'Agency',
    isConfigured: () => true,
    submitCase: jest.fn(async () => ({ externalId: 'ext-1', agencyName: 'Agency Ltd' })),
    withdrawCase: jest.fn(async () => undefined),
    extractWebhookCaseId: (body: string) => JSON.parse(body).id,
    verifyWebhookSignature: (_body: string, signature?: string) => signature === 'good',
    parseWebhookEvents: (body: string) =>
      JSON.parse(body).events.map((event: any) => ({ ...event, occurredAt: new Date() })),
  };
  readonly service: CollectionService;

  constructor() {
    const manager: any = {
      query: async () => [],
      getRepository: (entity: unknown) =>
        entity === DocumentSettlementEntity
          ? {
              findOne: async ({ where }: any) =>
                this.settlements.find((row) => row.type === where.type && row.sourceRef === where.sourceRef) ?? null,
              find: async () => this.settlements,
              create: (row: any) => row,
              save: async (row: any) => {
                this.settlements.push({ id: `s-${this.settlements.length}`, ...row });

                return this.settlements[this.settlements.length - 1];
              },
            }
          : {
              findOneOrFail: async () => ({ ...this.invoice }),
              update: async (_id: string, patch: any) => Object.assign(this.invoice, patch),
              createQueryBuilder: () => {
                const qb: any = { where: () => qb, setLock: () => qb, getOne: async () => ({ ...this.invoice }) };

                return qb;
              },
            },
    };
    const dataSource: any = { manager, transaction: async (work: any) => await work(manager) };
    const found = () => (this.case ? { ...this.case } : null);
    const cases: any = {
      create: (row: any) => ({ recoveredAmount: 0, commissionAmount: 0, tenantId: 'default', ...row }),
      save: async (row: any) => {
        row.id ??= 'case-1';
        this.case = { ...row };

        return row;
      },
      findById: async (id: string) => (id === 'case-1' ? found() : null),
      lockById: async () => found(),
      findOpenByInvoiceId: async () => (this.case && this.case.status !== CollectionCaseStatus.CLOSED ? found() : null),
      findAllByProviderExternalId: async (_type: string, id: string) => (this.case?.externalId === id ? [found()] : []),
      findEventByRef: async (_case: string, ref: string) => this.events.find((row) => row.externalRef === ref) ?? null,
      addEvent: async (row: any) => {
        this.events.push({ id: `e-${this.events.length}`, ...row });

        return this.events[this.events.length - 1];
      },
    };
    const providers = new CollectionProviderFactory();

    providers.registerProvider(this.provider);
    this.service = new CollectionService(
      dataSource,
      providers,
      { getCollectionConfig: () => ({ agencyName: null, agencyEmail: null }) } as any,
      cases,
      {
        findById: async () => ({ ...this.dunningCase }),
        findByInvoiceId: async () => ({ ...this.dunningCase }),
      } as any,
      { findByCaseId: async () => this.notices } as any,
      { next: async () => ({ number: 'COL-2027-00001', numberScope: 'default' }) } as any,
      { findByIdOrThrow: async () => ({ ...this.invoice }) } as any,
      new DocumentSettlementService(dataSource),
      { compute: () => ({ open: 25 }) } as any,
      {
        buildCaseFile: async () => ({ pdfKey: 'pdf', jsonKey: 'json', pdf: Buffer.from('pdf'), data: {} }),
        readCollectionFile: async (key: string) => Buffer.from(key),
      } as any,
      this.dunning as any,
      { lockInvoiceAndCase: async () => ({ ...this.dunningCase }) } as any,
      {
        publish: (event: string) => this.published.push(event),
        publishInvoice: (event: string) => this.published.push(event),
      } as any,
      {
        publish: (event: string) => this.published.push(event),
        publishInvoice: (event: string) => this.published.push(event),
      } as any,
      { log: async () => undefined } as any,
      { onSettlementApplied: async () => undefined, onCollectionCommission: this.commission } as any,
    );
  }

  async handedOver(): Promise<this> {
    await this.service.handOver('inv-1', 'admin');

    return this;
  }

  async payout(amount: number, commission = 0, reference?: string) {
    return await this.service.recordPayout('case-1', { amount, commission, reference }, 'admin');
  }

  sum(type: SettlementType): number {
    return this.settlements.filter((row) => row.type === type).reduce((total, row) => total + row.amount, 0);
  }
}

describe('CollectionService', () => {
  const saved = process.env.BILLING_DEFAULT_COLLECTION_PROVIDER;
  let world: CollectionWorld;

  beforeEach(() => {
    process.env.BILLING_DEFAULT_COLLECTION_PROVIDER = 'agency';
    jest.useFakeTimers({ now: new Date('2027-03-01T10:00:00Z') });

    for (const level of ['log', 'warn'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation();
    }

    world = new CollectionWorld();
  });

  afterEach(() => {
    jest.useRealTimers();

    if (saved === undefined) {
      delete process.env.BILLING_DEFAULT_COLLECTION_PROVIDER;
    } else {
      process.env.BILLING_DEFAULT_COLLECTION_PROVIDER = saved;
    }
  });

  describe('handover', () => {
    it('hands over what is open and what dunning added', async () => {
      await world.handedOver();
      expect(world.case).toMatchObject({
        status: CollectionCaseStatus.SUBMITTED,
        principalAmount: 1000,
        chargesAmount: 25,
        externalId: 'ext-1',
        agencyName: 'Agency Ltd',
      });
      expect(world.provider.submitCase).toHaveBeenCalledWith(
        expect.objectContaining({ idempotencyKey: 'collection:case-1' }),
      );
      expect(world.dunningCase.status).toBe(DunningStatus.IN_COLLECTION);
      expect(world.published).toEqual(['collection_case.created', 'collection_case.submitted']);
    });

    it.each([
      ['before a notice was sent', (w: CollectionWorld) => (w.notices = []), 'payment deadline'],
      ['before its deadline', (w: CollectionWorld) => (w.notices[0].deadline = '2027-03-01'), 'payment deadline'],
      [
        'without open dunning',
        (w: CollectionWorld) => (w.dunningCase.status = DunningStatus.CLOSED),
        'active or paused',
      ],
      ['of a paid invoice', (w: CollectionWorld) => (w.invoice.balanceDue = 0), 'settled'],
      ['without a provider', (w: CollectionWorld) => (w.provider.isConfigured = () => false), 'No collection provider'],
    ])('is refused %s', async (_when, change, message) => {
      change(world);
      await expect(world.service.handOver('inv-1', null)).rejects.toThrow(message);
      expect(world.case).toBeNull();
      expect(world.provider.submitCase).not.toHaveBeenCalled();
    });

    it('happens once', async () => {
      await world.handedOver();
      world.dunningCase.status = DunningStatus.ACTIVE;
      await expect(world.service.handOver('inv-1', null)).rejects.toThrow('already in collection');
    });

    it('a failed submission can be repeated', async () => {
      world.provider.submitCase.mockRejectedValueOnce(new Error('agency offline'));
      await world.handedOver();
      expect(world.case).toMatchObject({ status: CollectionCaseStatus.FAILED, statusReason: 'agency offline' });
      await world.service.retrySubmission('case-1', 'admin');
      expect(world.case).toMatchObject({ status: CollectionCaseStatus.SUBMITTED, statusReason: null });
      await expect(world.service.retrySubmission('case-1', 'admin')).rejects.toThrow('pending or failed');
    });
  });

  describe('payouts', () => {
    beforeEach(async () => await world.handedOver());

    it('pay the invoice in full amounts, the commission is a cost of its own', async () => {
      await world.payout(400, 80, 'ref-1');
      expect(world.invoice).toMatchObject({ balanceDue: 600, status: InvoiceStatus.OVERDUE });
      expect(world.commission).toHaveBeenCalledTimes(1);
      // The agency sends the same statement again.
      await world.payout(400, 80, 'ref-1');
      expect(world.invoice.balanceDue).toBe(600);
      await world.payout(600);
      expect(world.invoice).toMatchObject({ balanceDue: 0, status: InvoiceStatus.PAID });
      expect(world.case).toMatchObject({
        status: CollectionCaseStatus.CLOSED,
        outcome: CollectionCaseOutcome.RECOVERED,
        recoveredAmount: 1000,
        commissionAmount: 80,
      });
      expect(world.commission).toHaveBeenCalledTimes(1);
      expect(world.dunning.afterCollectionClosed).toHaveBeenCalledTimes(1);
    });

    it.each([
      [{ amount: 0 }, 'must be positive'],
      [{ amount: Number.NaN }, 'must be positive'],
      [{ amount: 10, commission: 11 }, 'commission'],
      [{ amount: 10, commission: -1 }, 'commission'],
      [{ amount: 10, occurredAt: '2027-03-02' }, 'future'],
      [{ amount: 10, occurredAt: '2027-02-01' }, 'before the handover'],
      [{ amount: 10, occurredAt: 'yesterday' }, 'future'],
    ])('refuses %j', async (input, message) => {
      await expect(world.service.recordPayout('case-1', input, 'admin')).rejects.toThrow(message);
      expect(world.settlements).toEqual([]);
    });
  });

  describe('closing', () => {
    beforeEach(async () => await world.handedOver());

    const close = async (outcome: CollectionCaseOutcome) => await world.service.close('case-1', { outcome }, 'admin');

    it('writes off what could not be collected', async () => {
      await world.payout(300);
      await expect(close(CollectionCaseOutcome.UNCOLLECTIBLE)).resolves.toMatchObject({
        outcome: CollectionCaseOutcome.PARTIALLY_RECOVERED,
      });
      expect(world.sum(SettlementType.WRITE_OFF)).toBe(700);
      expect(world.invoice.balanceDue).toBe(0);
      expect(world.published).toContain('invoice.written_off');
      await expect(close(CollectionCaseOutcome.UNCOLLECTIBLE)).rejects.toThrow('already closed');
    });

    it('money that arrives after the write-off lowers the loss and is no credit of the debtor', async () => {
      await close(CollectionCaseOutcome.UNCOLLECTIBLE);
      expect(world.invoice.status).toBe(InvoiceStatus.WRITTEN_OFF);
      await world.payout(200, 40);
      expect(world.invoice.balanceDue).toBe(0);
      expect(world.sum(SettlementType.WRITE_OFF) - world.sum(SettlementType.WRITE_OFF_REVERSAL)).toBe(800);
      expect(world.case).toMatchObject({ status: CollectionCaseStatus.CLOSED, recoveredAmount: 200 });
    });

    it('withdrawing leaves the invoice open', async () => {
      await close(CollectionCaseOutcome.WITHDRAWN);
      expect(world.provider.withdrawCase).toHaveBeenCalledWith('ext-1', null);
      expect(world.invoice.balanceDue).toBe(1000);
      expect(world.settlements).toEqual([]);
    });

    it('stays open when the agency does not take the withdrawal', async () => {
      world.provider.withdrawCase.mockRejectedValue(new Error('in court'));
      await expect(close(CollectionCaseOutcome.WITHDRAWN)).rejects.toThrow('in court');
      expect(world.case.status).toBe(CollectionCaseStatus.SUBMITTED);
    });

    it('recovered needs a settled invoice; a settled one is never written off', async () => {
      await expect(close(CollectionCaseOutcome.RECOVERED)).rejects.toThrow('still open');
      Object.assign(world.invoice, { balanceDue: 0, status: InvoiceStatus.PAID });
      await expect(close(CollectionCaseOutcome.UNCOLLECTIBLE)).resolves.toMatchObject({
        outcome: CollectionCaseOutcome.RECOVERED,
      });
      expect(world.settlements).toEqual([]);
    });
  });

  describe('webhooks of the agency', () => {
    beforeEach(async () => await world.handedOver());

    const send = async (events: object[], signature = 'good', id = 'ext-1', type = 'agency') =>
      await world.service.handleWebhook(
        type,
        JSON.stringify({ id, events: events.map((event) => ({ externalCaseId: 'ext-1', ...event })) }),
        { 'x-signature': signature },
      );

    it('books every event once', async () => {
      const payout = { eventId: 'p-1', type: 'payout', amount: 250, commission: 50 };

      await expect(send([payout])).resolves.toBe('applied');
      await expect(send([payout])).resolves.toBe('ignored');
      expect(world.invoice.balanceDue).toBe(750);
      await expect(send([{ eventId: 's-1', type: 'status', reason: 'Debtor moved' }])).resolves.toBe('applied');
      expect(world.case.statusReason).toBe('Debtor moved');
      const closed = { eventId: 'c-1', type: 'closed', outcome: CollectionCaseOutcome.UNCOLLECTIBLE };

      await expect(send([closed])).resolves.toBe('applied');
      await expect(send([closed])).resolves.toBe('ignored');
      expect(world.sum(SettlementType.WRITE_OFF)).toBe(750);
    });

    it('books nothing without a valid signature, for other cases or providers', async () => {
      const payout = { eventId: 'p-1', type: 'payout', amount: 250 };

      await expect(send([payout], 'forged')).rejects.toThrow('signature');
      await expect(send([payout], 'good', 'ext-9')).resolves.toBe('ignored');
      await expect(send([{ ...payout, externalCaseId: 'ext-2' }])).resolves.toBe('ignored');
      await expect(send([payout], 'good', 'ext-1', 'other')).rejects.toThrow('Unknown collection provider');
      expect(world.settlements).toEqual([]);
    });
  });

  it('keeps notes and serves the case file', async () => {
    await world.handedOver();
    await expect(world.service.addNote('case-1', ' \u0007 ', 'admin')).rejects.toThrow('required');
    await world.service.addNote('case-1', ' called ', 'admin');
    expect(world.events[world.events.length - 1]).toMatchObject({ type: 'note', note: 'called' });
    await expect(world.service.caseFile('case-1', 'pdf')).resolves.toMatchObject({ fileName: 'COL-2027-00001.pdf' });
    await expect(world.service.caseFile('case-2', 'pdf')).rejects.toThrow('not found');
  });
});
