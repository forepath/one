import { randomUUID } from 'crypto';

import { Logger } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import {
  CollectionMode,
  DunningCloseReason,
  DunningInterestRule,
  DunningMode,
  DunningStatus,
  type DunningThreshold,
} from '../constants/dunning.constants';

import { DunningCaseStore } from './dunning-case-store.service';
import { DunningChargesService } from './dunning-charges.service';
import { DunningService } from './dunning.service';

const DAY = 24 * 60 * 60 * 1000;

/** The dunning engine with in-memory rows: the daily job runs over an overdue invoice of 1,000 EUR. */
class DunningWorld {
  readonly invoice: any = {
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'I-1',
    currency: 'EUR',
    status: InvoiceStatus.OVERDUE,
    totalGross: 1000,
    balanceDue: 1000,
    dueDate: '2027-03-01',
  };
  readonly profile: any = { id: 'profile-1', customerType: 'business', dunningBlocked: false };
  readonly notices: any[] = [];
  readonly settlements: any[] = [];
  readonly events: string[] = [];
  readonly sent: string[] = [];
  readonly suspended: any[] = [];
  readonly settings = {
    mode: DunningMode.AUTOMATIC,
    minAmount: 10,
    interest: { rule: DunningInterestRule.FIXED, fixedRatePercent: 7.3, referenceRateOverride: null },
    flatFeeBusiness: true,
    orderBlockThreshold: 'off' as DunningThreshold,
    suspensionThreshold: 'off' as DunningThreshold,
  };
  collectionMode = CollectionMode.MANUAL;
  case: any = null;
  lifted = 0;
  sendingFails = false;
  readonly handOver = jest.fn(async () => undefined);
  readonly service: DunningService;

  constructor() {
    const config: any = {
      getDunningConfig: () => this.settings,
      getCollectionConfig: () => ({ mode: this.collectionMode, graceDays: 2 }),
    };
    const levels: any = {
      getLevels: async () => [
        { level: 1, name: 'Reminder', daysAfterPrevious: 7, paymentDeadlineDays: 10, costReimbursement: 0 },
        { level: 2, name: 'Notice', daysAfterPrevious: 3, paymentDeadlineDays: 10, costReimbursement: 2.5 },
        { level: 3, name: 'Final notice', daysAfterPrevious: 3, paymentDeadlineDays: 7, costReimbursement: 9 },
      ],
    };
    const found = () => (this.case ? { ...this.case } : null);
    const cases: any = {
      create: (dto: any) => ({
        feesTotal: 0,
        chargesCollected: 0,
        chargesWaived: 0,
        chargesWaivedAt: null,
        flatFeeApplied: false,
        defaultSince: null,
        servicesSuspendedAt: null,
        ...dto,
      }),
      save: async (row: any) => {
        row.id ??= 'case-1';
        this.case = { ...row };

        return row;
      },
      findById: async () => found(),
      findByInvoiceId: async () => found(),
      lockByInvoiceId: async () => found(),
      findOpenByUserId: async () => (this.case && this.case.status !== DunningStatus.CLOSED ? [found()] : []),
    };
    const manager: any = {
      query: async () => [],
      getRepository: () => ({ findOneOrFail: async () => ({ ...this.invoice }) }),
    };
    const dataSource: any = {
      manager,
      transaction: async (work: any) => await work(manager),
      query: async (sql: string, params: any[]) => {
        if (sql.includes('services_suspended_at = now()')) {
          this.case.servicesSuspendedAt = new Date();
        } else if (sql.includes('services_suspended_at = NULL')) {
          this.case.servicesSuspendedAt = null;
        } else if (sql.includes('interest_accrued')) {
          [this.case.interestAccrued, this.case.interestAccruedUntil] = params;
        } else if (sql.includes('dunning_blocked')) {
          [this.profile.dunningBlocked] = params;
        }

        return [];
      },
    };
    const notifications: any = {
      publish: (event: string) => this.events.push(event),
      publishDunningNoticeSent: () => this.events.push('dunning_notice.sent'),
      publishCustomerBlocked: () => this.events.push('customer_profile.updated'),
    };

    this.service = new DunningService(
      dataSource,
      config,
      levels,
      new DunningChargesService(config),
      cases,
      {
        create: (dto: any) => ({ id: randomUUID(), sentAt: null, pdfStorageKey: null, ...dto }),
        save: async (row: any) => {
          this.notices.push(row);

          return row;
        },
        findById: async (id: string) => this.notices.find((row) => row.id === id) ?? null,
        findByInvoiceId: async () => this.notices,
        claimDelivery: async (id: string, sentAt: Date, sentVia: string) => {
          const notice = this.notices.find((row) => row.id === id && !row.sentAt);

          return notice ? !!Object.assign(notice, { sentAt, sentVia }) : false;
        },
      } as any,
      { next: async () => ({ number: `DUN-${this.notices.length + 1}`, numberScope: '2027' }) } as any,
      {
        findById: async (id: string) => (id === 'inv-1' ? { ...this.invoice } : null),
        findByIdOrThrow: async () => ({ ...this.invoice }),
      } as any,
      { findByUserId: async (id: string) => (id === 'user-1' ? this.profile : null) } as any,
      { listForDocument: async () => this.settlements } as any,
      {
        ensureNoticePdf: async (notice: any) => (notice.pdfStorageKey = `${notice.number}.pdf`),
        readNoticePdf: async (key: string) => Buffer.from(key),
      } as any,
      {
        sendDocument: async ({ documentId }: any) => {
          if (this.sendingFails) {
            throw new Error('no email address');
          }

          this.sent.push(documentId);
        },
      } as any,
      notifications,
      { log: async () => undefined } as any,
      {
        suspendCustomerForDunning: async (...args: any[]) => this.suspended.push(args),
        liftDunningSuspensions: async () => (this.lifted += 1),
      } as any,
      new DunningCaseStore(dataSource, cases, notifications),
    );
    this.service.registerCollectionHandover({ handOver: this.handOver });
  }

  /** The daily job until the end of `day`. */
  async runUntil(day: string): Promise<void> {
    const end = Date.parse(`${day}T06:00:00Z`);

    while (Date.now() < end) {
      jest.setSystemTime(Date.now() + DAY);
      await this.service.syncInvoice('inv-1');
    }
  }

  async pay(amount: number): Promise<void> {
    this.settlements.push({ type: 'payment', amount, occurredAt: new Date() });
    this.invoice.balanceDue -= amount;
    this.invoice.status = this.invoice.balanceDue > 0 ? InvoiceStatus.PARTIALLY_PAID : InvoiceStatus.PAID;
    await this.service.syncInvoice('inv-1');
  }

  get issued() {
    return this.notices.map(({ level, noticeDate, deadline }) => [level, noticeDate, deadline]);
  }
}

describe('Dunning over time', () => {
  let world: DunningWorld;
  const everyNotice = [
    [1, '2027-03-08', '2027-03-18'],
    [2, '2027-03-21', '2027-03-31'],
    [3, '2027-04-03', '2027-04-10'],
  ];

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] }).setSystemTime(new Date('2027-03-01T06:00:00Z'));
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    world = new DunningWorld();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('issues every notice once, on its day, with the charges of that day', async () => {
    await world.runUntil('2027-05-01');

    expect(world.issued).toEqual(everyNotice);
    expect(world.sent).toEqual(world.notices.map(({ id }) => id));
    // Interest from 19 March (7.3 % of 1,000 = 0.20 a day), the flat fee once, costs of at most 5.
    expect(
      world.notices.map(({ interestAmount, feesAmount, flatFeeAmount, totalDue }) => [
        interestAmount,
        feesAmount,
        flatFeeAmount,
        totalDue,
      ]),
    ).toEqual([
      [0, 0, 0, 1000],
      [0.4, 2.5, 40, 1042.9],
      [3, 5, 0, 1050.5],
    ]);
    expect(world.handOver).not.toHaveBeenCalled();
  });

  it('hands over to collection after the grace period, every day until it worked', async () => {
    world.collectionMode = CollectionMode.AUTOMATIC;
    world.handOver.mockRejectedValueOnce(new Error('agency unavailable'));
    await world.runUntil('2027-04-12');
    expect(world.handOver).not.toHaveBeenCalled();
    await world.runUntil('2027-04-14');
    expect(world.handOver.mock.calls).toEqual([
      ['inv-1', null],
      ['inv-1', null],
    ]);

    await world.service.markInCollection({ query: async () => [] } as any, world.case, 'collection-1');
    await world.runUntil('2027-05-01');
    expect(world.handOver).toHaveBeenCalledTimes(2);
    expect(world.case).toMatchObject({ status: 'in_collection', collectionCaseId: 'collection-1', nextActionOn: null });
  });

  it('only proposes notices until an admin releases them, one level at a time', async () => {
    world.settings.mode = DunningMode.PROPOSAL;
    await world.runUntil('2027-03-15');
    expect(world.notices).toEqual([]);

    const released = await world.service.releaseProposals(['inv-1', 'inv-1'], { actorUserId: 'admin' });

    expect(released).toEqual([{ invoiceId: 'inv-1', noticeId: expect.any(String), noticeNumber: 'DUN-1' }]);
    // A second click: the next level is not due yet.
    await expect(world.service.releaseProposals(['inv-1'], { actorUserId: 'admin' })).resolves.toEqual([
      { invoiceId: 'inv-1', error: 'The next notice is not due yet' },
    ]);
    await expect(world.service.issueNextNotice('inv-1', { expectedLevel: 1 })).rejects.toThrow('issued meanwhile');
    expect(world.issued).toEqual([[1, '2027-03-15', '2027-03-25']]);
  });

  it.each([
    ['dunning is off', (w: DunningWorld) => (w.settings.mode = DunningMode.OFF)],
    ['the balance is below the minimum', (w: DunningWorld) => (w.settings.minAmount = 1000.01)],
    ['the customer is excluded', (w: DunningWorld) => (w.profile.dunningBlocked = true)],
    ['the invoice is not overdue yet', (w: DunningWorld) => (w.invoice.status = InvoiceStatus.ISSUED)],
  ])('opens no case when %s', async (_reason, prepare) => {
    prepare(world);
    await world.runUntil('2027-04-01');

    expect(world.case).toBeNull();
    await expect(world.service.issueNextNotice('inv-1')).rejects.toThrow('no dunning case');
  });

  it('a payment closes the case; a returned payment continues with the next level', async () => {
    await world.runUntil('2027-03-10');
    await world.pay(1000);
    expect(world.case).toMatchObject({ status: 'closed', closeReason: DunningCloseReason.PAID, nextActionOn: null });
    await expect(world.service.issueNextNotice('inv-1')).rejects.toThrow('Dunning is closed');
    await world.runUntil('2027-04-01');
    expect(world.issued).toHaveLength(1);
    await expect(world.service.openChargesForInvoice(world.invoice)).resolves.toBe(0);

    world.settlements.push({ type: 'payment_reversal', amount: 1000, occurredAt: new Date() });
    Object.assign(world.invoice, { balanceDue: 1000, status: InvoiceStatus.OVERDUE });
    await world.runUntil('2027-04-02');
    expect(world.issued).toEqual([everyNotice[0], [2, '2027-04-02', '2027-04-12']]);
  });

  it('interest follows what is still open after a part payment', async () => {
    await world.runUntil('2027-03-29');
    await expect(world.service.openChargesForInvoice(world.invoice)).resolves.toBeCloseTo(42.5 + 10 * 0.2, 2);
    await world.pay(500);
    await world.runUntil('2027-04-03');

    // Ten days on 1,000 and five days on 500.
    expect(world.notices[2]).toMatchObject({ principalDue: 500, interestAmount: 2.5 });
  });

  it('stands still while paused, and continues after the pause', async () => {
    await world.runUntil('2027-03-10');
    await expect(world.service.pause('inv-1', { until: '2027-03-10', actorUserId: 'admin' })).rejects.toThrow('future');
    await world.service.pause('inv-1', { until: '2027-04-20', reason: ' Payment\nplan ', actorUserId: 'admin' });
    expect(world.case).toMatchObject({ status: 'paused', pauseReason: 'Payment plan' });
    await expect(world.service.pause('inv-1', { actorUserId: 'admin' })).rejects.toThrow('Only active');
    await world.runUntil('2027-04-19');
    expect(world.issued).toHaveLength(1);
    await world.runUntil('2027-04-20');
    expect(world.issued).toEqual([everyNotice[0], [2, '2027-04-20', '2027-04-30']]);
    expect(world.events).toEqual(expect.arrayContaining(['dunning_case.paused', 'dunning_case.resumed']));

    await expect(world.service.resume('inv-1', 'admin')).rejects.toThrow('not paused');
    await world.service.pause('inv-1', { actorUserId: 'admin' });
    await world.runUntil('2027-06-01');
    expect(world.issued).toHaveLength(2);
    await world.service.resume('inv-1', 'admin');
    expect(world.case).toMatchObject({ status: 'active', nextActionOn: '2027-06-01' });
  });

  it('waived charges stay waived, nothing further accrues', async () => {
    await world.runUntil('2027-03-29');
    await world.service.waiveCharges('inv-1', { actorUserId: 'admin' });
    expect(world.case.chargesWaived).toBeCloseTo(44.5, 2);
    await expect(world.service.waiveCharges('inv-1', { actorUserId: 'admin' })).rejects.toThrow('already');
    await world.runUntil('2027-05-01');

    expect(world.notices[2]).toMatchObject({ feesAmount: 0, flatFeeAmount: 0, chargesOpen: 0, totalDue: 1000 });
  });

  it('suspends services from the configured level on, and lifts it with the payment', async () => {
    world.settings.suspensionThreshold = 2;
    await world.runUntil('2027-03-20');
    expect(world.suspended).toEqual([]);
    await world.runUntil('2027-03-21');
    expect(world.suspended[0]).toEqual(['user-1', expect.stringContaining('level 2'), { createdAfter: null }]);
    // Later runs only look at services created since then.
    await world.runUntil('2027-03-22');
    expect(world.suspended[world.suspended.length - 1][2]).toEqual({ createdAfter: expect.any(Date) });
    expect(world.lifted).toBe(0);
    await world.pay(1000);
    expect(world.lifted).toBe(1);
    expect(world.case.servicesSuspendedAt).toBeNull();
  });

  it('a dispute lifts the suspension, an excluded customer is not suspended', async () => {
    world.settings.suspensionThreshold = 1;
    await world.runUntil('2027-03-08');
    await world.service.pause('inv-1', { actorUserId: 'admin' });
    expect(world.lifted).toBe(1);

    await world.service.setCustomerBlocked('user-1', true, 'admin');
    await world.service.resume('inv-1', 'admin');
    world.suspended.length = 0;
    await world.runUntil('2027-04-20');
    expect(world.suspended).toEqual([]);
    expect(world.issued).toHaveLength(1);
    await expect(world.service.setCustomerBlocked('nobody', true, 'admin')).rejects.toThrow('not found');
  });

  it.each([
    [InvoiceStatus.OVERDUE, 1000, { status: 'paused', pauseReason: 'Withdrawn from collection' }],
    [InvoiceStatus.PAID, 0, { status: 'closed', closeReason: DunningCloseReason.COLLECTION_CLOSED }],
  ])('after collection ended with the invoice %s', async (status, balanceDue, expected) => {
    await world.runUntil('2027-04-14');
    await world.service.markInCollection({ query: async () => [] } as any, world.case, 'collection-1');
    Object.assign(world.invoice, { status, balanceDue });
    await world.service.afterCollectionClosed(world.case, world.invoice, null);

    expect(world.case).toMatchObject(expected);
  });

  it('a notice that could not be sent stays issued and is reported to the admin', async () => {
    world.sendingFails = true;
    await world.runUntil('2027-03-08');
    expect(world.issued).toHaveLength(1);
    expect(world.notices[0].sentAt).toBeNull();

    await world.runUntil('2027-03-20');
    await expect(world.service.issueNextNotice('inv-1', { actorUserId: 'admin' })).rejects.toThrow('no email address');
    expect(world.issued).toHaveLength(2);
  });

  it('marks a notice as sent once, not before it was written and not in the future', async () => {
    await world.runUntil('2027-03-10');

    const { id } = world.notices[0];

    await expect(world.service.markNoticeSent(id, '2027-03-07', 'admin')).rejects.toThrow('before the notice date');
    await expect(world.service.markNoticeSent(id, '2027-03-12', 'admin')).rejects.toThrow('future');
    await expect(world.service.markNoticeSent('other', undefined, 'admin')).rejects.toThrow('not found');
    await expect(world.service.markNoticeSent(id, '2027-03-09', 'admin')).resolves.toMatchObject({ sentVia: 'manual' });
    await expect(world.service.markNoticeSent(id, undefined, 'admin')).rejects.toThrow('already been sent');
  });

  it('customers read only their own notices', async () => {
    await world.runUntil('2027-03-08');

    const [notice] = await world.service.listNotices('inv-1');

    await expect(world.service.noticePdf(notice.id, 'user-1')).resolves.toMatchObject({
      content: Buffer.from('DUN-1.pdf'),
    });
    await expect(world.service.noticePdf(notice.id, 'user-2')).rejects.toThrow('not found');
    notice.pdfStorageKey = null;
    await expect(world.service.ensurePdf(notice)).resolves.toBe('DUN-1.pdf');
  });
});
