import { TestBed } from '@angular/core/testing';
import {
  AdminArticleOrdersService,
  AdminBillingService,
  AdminCustomerProfilesService,
  AdminEmployeeProfilesService,
  AdminInventoryService,
  AdminOffersService,
  AdminProjectsService,
  AdminShipmentsService,
  AdminSupplierProfilesService,
  AdminVehiclesService,
  CustomerReferencesService,
  ProjectTicketsService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { firstValueFrom, of } from 'rxjs';

import { LinkTargetSearchService, linkTargetParentId } from './link-target-search.service';

describe('LinkTargetSearchService', () => {
  const customers = {
    list: jest.fn(() =>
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
  const contracts = { list: jest.fn(), listContracts: jest.fn(() => of([{ id: 'k1', contractNumber: 'K-1' }])) };
  const invoices = {
    listInvoices: jest.fn(() => of({ items: [{ id: 'i1', invoiceNumber: null, userEmail: 'x@y.z' }] })),
  };

  function create(): LinkTargetSearchService {
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminCustomerProfilesService, useValue: customers },
        { provide: AdminSupplierProfilesService, useValue: contracts },
        { provide: AdminEmployeeProfilesService, useValue: {} },
        { provide: AdminOffersService, useValue: {} },
        { provide: AdminBillingService, useValue: invoices },
        { provide: AdminArticleOrdersService, useValue: {} },
        { provide: AdminShipmentsService, useValue: {} },
        { provide: AdminProjectsService, useValue: {} },
        { provide: ProjectTicketsService, useValue: tickets },
        { provide: CustomerReferencesService, useValue: references },
        { provide: AdminVehiclesService, useValue: {} },
        { provide: AdminInventoryService, useValue: {} },
      ],
    });

    return TestBed.inject(LinkTargetSearchService);
  }

  beforeEach(() => jest.clearAllMocks());

  it('searches customers through the admin list and links the profile id', async () => {
    const options = await firstValueFrom(create().search('customer_profile', ' acme ', null, 20));

    expect(customers.list).toHaveBeenCalledWith({ search: 'acme', limit: 20 });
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
    expect(contracts.listContracts).toHaveBeenCalledWith('s1', 'k');

    await firstValueFrom(service.search('customer_reference', 'po', 'u1', 20));
    expect(references.list).toHaveBeenCalledWith({ kind: 'admin', userId: 'u1' }, { search: 'po', limit: 20 });
  });

  it('derives the parent scope (account for references, object id otherwise)', () => {
    expect(linkTargetParentId('customer_reference', { id: 'p1', userId: 'u1', primary: 'A' })).toBe('u1');
    expect(linkTargetParentId('project_ticket', { id: 'pr1', primary: 'P' })).toBe('pr1');
    expect(linkTargetParentId('project_ticket', null)).toBeNull();
  });
});
