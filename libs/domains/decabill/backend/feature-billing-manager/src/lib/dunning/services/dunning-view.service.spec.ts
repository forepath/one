import { StreamableFile } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { DunningCustomerController } from '../controllers/dunning-customer.controller';

import { DunningAmountDueService } from './dunning-amount-due.service';
import { DunningConfigService } from './dunning-config.service';
import { DunningViewService } from './dunning-view.service';

const invoice: any = {
  id: 'inv-1',
  userId: 'user-1',
  invoiceNumber: 'I-1',
  currency: 'EUR',
  status: InvoiceStatus.OVERDUE,
  balanceDue: '100.00',
  totalGross: '100.00',
};
const dunningCase: any = {
  id: 'case-1',
  invoiceId: 'inv-1',
  userId: 'user-1',
  currency: 'EUR',
  status: 'active',
  level: 1,
  feesTotal: '5',
  interestAccrued: '2.5',
  chargesCollected: '1',
  chargesWaived: '0',
  chargesWaivedAt: null,
  nextActionOn: '2027-03-01',
  updatedAt: new Date('2027-03-01'),
};
const notice: any = {
  id: 'notice-1',
  invoiceId: 'inv-1',
  number: 'DUN-1',
  level: 1,
  deadline: '2027-02-20',
  principalDue: '100',
  interestAmount: '0',
  feesAmount: '0',
  flatFeeAmount: '0',
  chargesOpen: '0',
  totalDue: '100',
  sentAt: null,
};

describe('DunningViewService', () => {
  const cases = { findByInvoiceId: jest.fn(), findPage: jest.fn(), countByStatus: jest.fn(async () => ({ due: 1 })) };
  const invoices = {
    findByIdForUser: jest.fn(async (_id: string, userId: string) => (userId === 'user-1' ? invoice : null)),
    findByIdOrThrow: jest.fn(async () => invoice),
    findById: jest.fn(async () => invoice),
  };
  const collections = {
    findById: jest.fn(),
    findPage: jest.fn(),
    countByStatus: jest.fn(async () => ({})),
    listEvents: jest.fn(async () => [{ id: 'event-1', type: 'payment', occurredAt: '2027-04-01' }]),
  };
  const dunning = { currentCharges: jest.fn(async () => ({ interest: 2.5, open: 6.5 })), noticePdf: jest.fn() };
  const views = new DunningViewService(
    dunning as never,
    { getLevels: async () => [{}, {}, {}] } as never,
    cases as never,
    { findByCaseId: async () => [notice] } as never,
    collections as never,
    invoices as never,
    { findByUserId: async () => ({ dunningBlocked: true }), findByUserIds: async () => [] } as never,
  );

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2027-03-01T10:00:00Z') });
    cases.findByInvoiceId.mockResolvedValue(dunningCase);
  });

  afterEach(() => jest.useRealTimers());

  it('customers see what is due and nothing internal, only of their own invoices', async () => {
    const view = await views.customerInvoiceView('inv-1', 'user-1');

    expect(view).toMatchObject({ principalDue: 100, amountDue: 106.5, charges: { fees: 5, collected: 1, open: 6.5 } });
    expect(view.actions).toBeUndefined();
    expect(view.customerDunningBlocked).toBeUndefined();
    expect(view.notices[0].canSend).toBeUndefined();
    await expect(views.customerInvoiceView('inv-1', 'user-2')).rejects.toThrow('not found');
  });

  it('an invoice without a case is due as it is', async () => {
    cases.findByInvoiceId.mockResolvedValue(null);
    await expect(views.adminInvoiceView('inv-1')).resolves.toMatchObject({
      status: null,
      amountDue: 100,
      actions: { canIssueNotice: false, canPause: false, canWaive: false, canHandOver: false },
    });
  });

  it.each([
    [{}, { canIssueNotice: true, canPause: true, canResume: false, canWaive: true, canHandOver: true }, 'notice'],
    [{ level: 3 }, { canIssueNotice: false, canHandOver: true }, 'handover'],
    [{ status: 'paused' }, { canIssueNotice: false, canPause: false, canResume: true, canHandOver: true }, null],
    [{ status: 'in_collection' }, { canPause: false, canWaive: true, canHandOver: false }, null],
    [{ status: 'closed' }, { canPause: false, canWaive: false, canHandOver: false }, null],
    [{ chargesWaivedAt: new Date() }, { canWaive: false }, 'notice'],
  ])('offers admins what the case allows: %j', async (patch, actions, nextStep) => {
    cases.findByInvoiceId.mockResolvedValue({ ...dunningCase, ...patch });
    await expect(views.adminInvoiceView('inv-1')).resolves.toMatchObject({ actions, nextStep });
  });

  it('lists cases with their open charges', async () => {
    cases.findPage.mockResolvedValue({
      items: [
        { ...dunningCase, invoice },
        { ...dunningCase, invoice, status: 'closed' },
        { ...dunningCase, invoice, chargesWaivedAt: new Date() },
      ],
      total: 3,
    });
    const list = await views.listCases({});

    expect(cases.findPage).toHaveBeenCalledWith(
      expect.objectContaining({ statuses: ['active'], dueOnly: true, limit: 25, offset: 0, today: '2027-03-01' }),
    );
    expect(list.items.map(({ chargesOpen, due }) => [chargesOpen, due])).toEqual([
      [6.5, true],
      [0, false],
      [0, true],
    ]);
    await views.listCases({ view: 'all' } as never);
    expect(cases.findPage).toHaveBeenLastCalledWith(expect.objectContaining({ statuses: undefined, dueOnly: false }));
    await views.listCases({ view: 'paused' } as never);
    expect(cases.findPage).toHaveBeenLastCalledWith(expect.objectContaining({ statuses: ['paused'] }));
  });

  it('shows collection cases with their events', async () => {
    const collection = {
      id: 'c-1',
      invoiceId: 'inv-1',
      userId: 'user-1',
      principalAmount: '100',
      handedOverAt: '2027-03-01',
    };

    collections.findById.mockResolvedValueOnce(collection).mockResolvedValueOnce(null);
    collections.findPage.mockResolvedValue({ items: [collection, collection], total: 2 });
    await expect(views.collectionCaseDetail('c-1')).resolves.toMatchObject({
      invoiceNumber: 'I-1',
      principalAmount: 100,
      events: [{ id: 'event-1' }],
    });
    await expect(views.collectionCaseDetail('c-2')).rejects.toThrow('not found');
    await expect(views.listCollectionCases({})).resolves.toMatchObject({ total: 2, items: [{ id: 'c-1' }, {}] });
  });

  describe('customer API', () => {
    const controller = new DunningCustomerController(views, dunning as never);
    const request = (id?: string) => ({ user: id ? { id, roles: ['user'] } : undefined }) as never;

    it('downloads a notice only through the own invoice it belongs to', async () => {
      const response = { setHeader: jest.fn() };

      dunning.noticePdf.mockResolvedValue({ notice, content: Buffer.from('pdf') });
      await expect(
        controller.noticePdf('inv-1', 'notice-1', request('user-1'), response as never),
      ).resolves.toBeInstanceOf(StreamableFile);
      expect(response.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="DUN-1.pdf"');
      dunning.noticePdf.mockResolvedValue({ notice: { ...notice, invoiceId: 'inv-2' }, content: Buffer.from('') });
      await expect(controller.noticePdf('inv-1', 'notice-1', request('user-1'))).rejects.toThrow('not found');
      await expect(controller.noticePdf('inv-1', 'notice-1', request('user-2'))).rejects.toThrow('not found');
      await expect(controller.noticePdf('inv-1', 'notice-1', request())).rejects.toThrow('not authenticated');
      await expect(controller.invoiceDunning('inv-1', request())).rejects.toThrow('not authenticated');
      await expect(controller.invoiceDunning('inv-1', request('user-1'))).resolves.toMatchObject({ amountDue: 106.5 });
    });
  });
});

describe('DunningAmountDueService', () => {
  const find = jest.fn();
  const service = new DunningAmountDueService(
    { getRepository: () => ({ findOne: find, find: async () => [] }) } as never,
    { compute: () => ({ open: 6.5 }) } as never,
  );

  it('adds the open charges to an open invoice only', async () => {
    find.mockResolvedValue(dunningCase);
    await expect(service.amountDue(invoice)).resolves.toBe(106.5);
    await expect(service.amountDue({ ...invoice, balanceDue: -5 })).resolves.toBe(-5);
    find.mockResolvedValue({ ...dunningCase, status: 'closed' });
    await expect(service.amountDue(invoice)).resolves.toBe(100);
    find.mockResolvedValue(null);
    await expect(service.amountDue(invoice)).resolves.toBe(100);
  });
});

describe('DunningConfigService', () => {
  const saved = { ...process.env };
  const service = new DunningConfigService();

  beforeEach(() => {
    for (const key of Object.keys(process.env).filter((name) => /^(DUNNING|COLLECTION)_/.test(name))) {
      delete process.env[key];
    }
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it('charges and hands over nothing by itself unless it is configured', () => {
    expect(service.getDunningConfig()).toMatchObject({
      mode: 'proposal',
      minAmount: 0,
      interest: { rule: 'off', fixedRatePercent: null, referenceRateOverride: null },
      flatFeeBusiness: false,
      orderBlockThreshold: 'off',
      suspensionThreshold: 'off',
    });
    expect(service.getCollectionConfig()).toMatchObject({ mode: 'manual', graceDays: 0, agencyEmail: null });
  });

  it('ignores values that make no sense', () => {
    Object.assign(process.env, {
      DUNNING_MODE: 'sometimes',
      DUNNING_MIN_AMOUNT: '-5',
      DUNNING_SUSPENSION_THRESHOLD: '12',
      DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT: '3',
      DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM: '2027-02-01',
      COLLECTION_HANDOVER_GRACE_DAYS: '-1',
      COLLECTION_AGENCY_EMAIL: 'nobody',
    });
    expect(service.getDunningConfig()).toMatchObject({
      mode: 'proposal',
      minAmount: 0,
      suspensionThreshold: 'off',
      interest: { referenceRateOverride: null },
    });
    expect(service.getCollectionConfig()).toMatchObject({ graceDays: 0, agencyEmail: null });
  });

  it('reads the settings of the tenant', () => {
    Object.assign(process.env, {
      DUNNING_MODE: 'automatic',
      DUNNING_MIN_AMOUNT: '10.5',
      DUNNING_SUSPENSION_THRESHOLD: '3',
      DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT: '3',
      DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM: '2027-01-01',
      COLLECTION_HANDOVER_GRACE_DAYS: '900',
    });
    expect(service.getDunningConfig()).toMatchObject({
      mode: 'automatic',
      minAmount: 10.5,
      suspensionThreshold: 3,
      interest: { referenceRateOverride: { validFrom: '2027-01-01', percent: 3 } },
    });
    expect(service.getCollectionConfig().graceDays).toBe(365);
  });
});
