import { TestBed } from '@angular/core/testing';
import { PROFILE_DIRECTORY, REFERENCE_REGISTRY } from '@decabill/profiles-api';
import {
  AdminArticleOrdersService,
  AdminBillingService,
  AdminInventoryService,
  AdminOffersService,
  AdminProjectsService,
  AdminShipmentsService,
  AdminVehiclesService,
  ProjectTicketsService,
  SupplierContractsService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { firstValueFrom, of } from 'rxjs';

import { LinkTargetSearchService } from './link-target-search.service';

describe('LinkTargetSearchService', () => {
  const customers = {
    listCustomers: jest.fn(() =>
      of({
        items: [
          { id: 'p1', userId: 'u1', customerNumber: 'C-1', company: 'Acme GmbH', email: 'a@acme.test' },
          { id: 'p2', userId: 'u2', customerNumber: 'C-2', firstName: 'Max', lastName: 'Muster' },
        ],
      }),
    ),
  };
  const references = {
    list: jest.fn(() => of({ items: [{ id: 'r1', value: 'PO-1', label: 'Order' }], total: 1 })),
  };
  const tickets = { list: jest.fn(() => of([{ id: 't1', title: 'Fix login' }])) };
  const contracts = { list: jest.fn(() => of([{ id: 'k1', contractNumber: 'K-1' }])) };
  const invoices = {
    listInvoices: jest.fn(() => of({ items: [{ id: 'i1', invoiceNumber: null, userEmail: 'x@y.z' }] })),
  };

  function create(): LinkTargetSearchService {
    TestBed.configureTestingModule({
      providers: [
        { provide: offeredToken(PROFILE_DIRECTORY), useValue: customers },
        { provide: SupplierContractsService, useValue: contracts },
        { provide: AdminOffersService, useValue: {} },
        { provide: AdminBillingService, useValue: invoices },
        { provide: AdminArticleOrdersService, useValue: {} },
        { provide: AdminShipmentsService, useValue: {} },
        { provide: AdminProjectsService, useValue: {} },
        { provide: ProjectTicketsService, useValue: tickets },
        { provide: offeredToken(REFERENCE_REGISTRY), useValue: references },
        { provide: AdminVehiclesService, useValue: {} },
        { provide: AdminInventoryService, useValue: {} },
      ],
    });

    return TestBed.inject(LinkTargetSearchService);
  }

  beforeEach(() => jest.clearAllMocks());

  it('searches customers through the admin list and links the profile id', async () => {
    const options = await firstValueFrom(create().search('customer_profile', ' acme ', null, 20));

    expect(customers.listCustomers).toHaveBeenCalledWith({ search: 'acme', limit: 20 });
    expect(options).toEqual([
      { id: 'p1', userId: 'u1', primary: 'Acme GmbH', secondary: 'C-1, a@acme.test' },
      { id: 'p2', userId: 'u2', primary: 'Max Muster', secondary: 'C-2' },
    ]);
  });

  it('falls back to the id for invoices without a number (drafts)', async () => {
    const options = await firstValueFrom(create().search('invoice', 'x'));

    expect(options).toEqual([{ id: 'i1', primary: 'i1', secondary: 'x@y.z' }]);
  });

  it('searches child types only within their parent', async () => {
    const service = create();

    expect(await firstValueFrom(service.search('project_ticket', 'fix'))).toEqual([]);
    expect(tickets.list).not.toHaveBeenCalled();

    expect(await firstValueFrom(service.search('project_ticket', 'fix', 'pr1', 20))).toEqual([
      { id: 't1', primary: 'Fix login' },
    ]);
    expect(tickets.list).toHaveBeenCalledWith({ projectId: 'pr1', search: 'fix', limit: 20 });

    expect(await firstValueFrom(service.search('supplier_contract', 'k', 's1'))).toEqual([
      { id: 'k1', primary: 'K-1' },
    ]);
    expect(contracts.list).toHaveBeenCalledWith('s1', 'k');

    await firstValueFrom(service.search('customer_reference', 'po', 'u1', 20));
    expect(references.list).toHaveBeenCalledWith({ kind: 'admin', userId: 'u1' }, { search: 'po', limit: 20 });
  });
});
