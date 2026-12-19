import { Injectable, inject } from '@angular/core';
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
  type AdminDocumentLinkType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { map, of, type Observable } from 'rxjs';

/** One suggestion of the link target typeahead: `id` is the id the link stores. */
export interface LinkTargetOption {
  id: string;
  /** Number or name (first line). */
  primary: string;
  /** Customer, email or other context (second line). */
  secondary?: string | null;
  /** Customer profiles: the account id (scopes the customer reference search). */
  userId?: string;
}

/** Link types whose only search endpoint is scoped to a parent object, and that parent's link type. */
export const LINK_TARGET_PARENT_TYPES: Partial<Record<AdminDocumentLinkType, AdminDocumentLinkType>> = {
  project_ticket: 'project',
  supplier_contract: 'supplier_profile',
  customer_reference: 'customer_profile',
};

/** The parent id a child search takes: the account for customer references, else the object id. */
export function linkTargetParentId(type: AdminDocumentLinkType, parent: LinkTargetOption | null): string | null {
  if (!parent) return null;

  return type === 'customer_reference' ? (parent.userId ?? null) : parent.id;
}

function personName(first?: string | null, last?: string | null): string {
  return [first, last].filter(Boolean).join(' ').trim();
}

/**
 * Searches link targets through the admin list endpoints (`search`, `limit`): the server applies the tenant and the
 * caller's permissions, so the suggestions only hold objects the caller may see.
 */
@Injectable({ providedIn: 'root' })
export class LinkTargetSearchService {
  private readonly customers = inject(AdminCustomerProfilesService);
  private readonly suppliers = inject(AdminSupplierProfilesService);
  private readonly employees = inject(AdminEmployeeProfilesService);
  private readonly offers = inject(AdminOffersService);
  private readonly billing = inject(AdminBillingService);
  private readonly orders = inject(AdminArticleOrdersService);
  private readonly shipments = inject(AdminShipmentsService);
  private readonly projects = inject(AdminProjectsService);
  private readonly tickets = inject(ProjectTicketsService);
  private readonly references = inject(CustomerReferencesService);
  private readonly vehicles = inject(AdminVehiclesService);
  private readonly inventory = inject(AdminInventoryService);

  search(
    type: AdminDocumentLinkType,
    term: string,
    parentId: string | null = null,
    limit = 20,
  ): Observable<LinkTargetOption[]> {
    const search = term.trim();

    switch (type) {
      case 'customer_profile':
        return this.customers.list({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              userId: item.userId,
              primary: item.company?.trim() || personName(item.firstName, item.lastName) || item.customerNumber,
              secondary: [item.customerNumber, item.email || item.userEmail].filter(Boolean).join(', '),
            })),
          ),
        );
      case 'supplier_profile':
        return this.suppliers.list({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: item.company?.trim() || personName(item.firstName, item.lastName) || item.supplierNumber,
              secondary: [item.supplierNumber, item.email].filter(Boolean).join(', '),
            })),
          ),
        );
      case 'employee_profile':
        return this.employees.list({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: personName(item.firstName, item.lastName) || item.employeeNumber,
              secondary: [item.employeeNumber, item.userEmail].filter(Boolean).join(', '),
            })),
          ),
        );
      case 'offer':
        return this.offers.list({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: item.offerNumber || item.id,
              secondary: item.customerName || item.userEmail,
            })),
          ),
        );
      case 'subscription':
        return this.billing.listSubscriptions({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: item.number || item.id,
              secondary: [item.planName, item.customerName].filter(Boolean).join(', '),
            })),
          ),
        );
      case 'article_order':
        return this.orders
          .list({ search, limit })
          .pipe(
            map((page) =>
              page.items.map((item) => ({ id: item.id, primary: item.orderNumber, secondary: item.customerEmail })),
            ),
          );
      case 'shipment':
        return this.shipments
          .list({ search, limit })
          .pipe(
            map((page) =>
              page.items.map((item) => ({ id: item.id, primary: item.shipmentNumber, secondary: item.customerEmail })),
            ),
          );
      case 'invoice':
        return this.billing.listInvoices({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: item.invoiceNumber || item.id,
              secondary: item.customerName || item.userEmail,
            })),
          ),
        );
      case 'project':
        return this.projects.list({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: item.name,
              secondary: item.customerName || item.userEmail,
            })),
          ),
        );
      case 'project_ticket':
        return parentId
          ? this.tickets
              .list({ projectId: parentId, search, limit })
              .pipe(map((items) => items.map((item) => ({ id: item.id, primary: item.title }))))
          : of([]);
      case 'supplier_contract':
        return parentId
          ? this.suppliers
              .listContracts(parentId, search)
              .pipe(
                map((items) => items.slice(0, limit).map((item) => ({ id: item.id, primary: item.contractNumber }))),
              )
          : of([]);
      case 'customer_reference':
        return parentId
          ? this.references
              .list({ kind: 'admin', userId: parentId }, { search, limit })
              .pipe(
                map((page) => page.items.map((item) => ({ id: item.id, primary: item.value, secondary: item.label }))),
              )
          : of([]);
      case 'vehicle':
        return this.vehicles.list({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: item.licensePlate,
              secondary: [item.make, item.model].filter(Boolean).join(' '),
            })),
          ),
        );
      case 'inventory_lending':
        return this.inventory.listLendings({ search, limit }).pipe(
          map((page) =>
            page.items.map((item) => ({
              id: item.id,
              primary: item.documentNumber || item.article.name,
              secondary: [item.article.name, item.borrower.name].filter(Boolean).join(', '),
            })),
          ),
        );
      default:
        return of([]);
    }
  }
}
