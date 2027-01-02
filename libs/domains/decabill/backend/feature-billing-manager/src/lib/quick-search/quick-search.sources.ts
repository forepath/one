import {
  companyOrPerson,
  CUSTOMER_NAME,
  customerRecords,
  from,
  LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES,
  ofTenant,
  ownedBy,
  personName,
  type QuickSearchArea,
  type QuickSearchEntity,
  SHOWS_CUSTOMER,
} from '@forepath/decabill/backend/util-contributor-host';
import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UserEntity } from '@forepath/identity/backend';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { CustomerCloudAccountEntity } from '../cloud-accounts/entities/customer-cloud-account.entity';
import {
  CUSTOMER_VISIBLE_INVOICE_STATUSES,
  OPEN_OVERDUE_INVOICE_STATUSES,
} from '../constants/invoice-status.constants';
import { CustomerDnsAccountEntity } from '../dns/entities/customer-dns-account.entity';
import { DnsZoneEntity } from '../dns/entities/dns-zone.entity';
import { legacyServiceBaseDomain } from '../dns/services/service-hostname-dns.service';
import { DocumentBuildingBlockEntity } from '../documents/entities/document-building-block.entity';
import { DocumentTemplateEntity } from '../documents/entities/document-template.entity';
import { DocumentEntity } from '../documents/entities/document.entity';
import { AddonEntity } from '../entities/addon.entity';
import { BackorderEntity, BackorderStatus } from '../entities/backorder.entity';
import { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { DatevExportEntity } from '../entities/datev-export.entity';
import { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { InvoiceEntity } from '../entities/invoice.entity';
import { MeterEntity } from '../entities/meter.entity';
import { PromotionEntity } from '../entities/promotion.entity';
import { ScriptEntity } from '../entities/script.entity';
import { ServicePlanEntity } from '../entities/service-plan.entity';
import { ServiceTypeEntity } from '../entities/service-type.entity';
import { SubscriptionItemEntity } from '../entities/subscription-item.entity';
import { SubscriptionEntity } from '../entities/subscription.entity';
import { SupplierInvoiceEntity } from '../entities/supplier-invoice.entity';
import { SupplierProfileEntity } from '../entities/supplier-profile.entity';
import { InventoryArticleEntity } from '../inventory/entities/inventory-article.entity';
import { InventoryWarehouseEntity } from '../inventory/entities/inventory-warehouse.entity';
import { OfferStatus } from '../offers/constants/offer-status.constants';
import { OfferEntity } from '../offers/entities/offer.entity';
import { ProjectMilestoneEntity } from '../projects/entities/project-milestone.entity';
import { ProjectTicketEntity } from '../projects/entities/project-ticket.entity';
import { ProjectEntity } from '../projects/entities/project.entity';
import { DISPATCHED_SHIPMENT_STATUSES } from '../shipments/constants/shipment.constants';
import { ShipmentEntity } from '../shipments/entities/shipment.entity';
import { ArticleOrderEntity } from '../shop/entities/article-order.entity';
import { VehicleEntity } from '../vehicles/entities/vehicle.entity';

import type { CoreQuickSearchSource } from './core-quick-search.types';

const SERVICE_NAME = "COALESCE(NULLIF(TRIM(item.display_name), ''), plan.name)";
const SERVICE_FQDN = "NULLIF(item.hostname, '') || '.' || COALESCE(zone.name, :legacyBaseDomain)";
const SERVICE_NAMES =
  "(SELECT string_agg(si.display_name, ' ') FROM billing_subscription_items si WHERE si.subscription_id = sub.id)";

function services(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'services',
    area,
    scopes: [area === 'admin' ? 'subscriptions:admin' : 'subscriptions:read'],
    scoped: (context) =>
      ownedBy(
        from(context, SubscriptionItemEntity, 'item')
          .innerJoin(SubscriptionEntity, 'sub', 'sub.id = item.subscription_id')
          .innerJoin(ServicePlanEntity, 'plan', 'plan.id = sub.plan_id')
          .leftJoin(DnsZoneEntity, 'zone', 'zone.id = item.dns_zone_id')
          .setParameter('legacyBaseDomain', legacyServiceBaseDomain())
          .where('sub.status IN (:...liveStatuses)', { liveStatuses: [...LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES] })
          .andWhere("(item.provisioning_status <> 'active' OR COALESCE(item.provider_reference, '') <> '')"),
        'sub.user_id',
        context,
        area,
      ),
    select: {
      id: 'item.id',
      title: SERVICE_NAME,
      subtitle: area === 'admin' ? CUSTOMER_NAME : `NULLIF(plan.name, ${SERVICE_NAME})`,
      number: 'sub.number',
      parentId: 'sub.id',
      section: "CASE WHEN item.provisioning_status = 'active' THEN 'detail' END",
    },
    // The names and addresses the service page shows; stored by the last status check, no request to the provider.
    columns: ['item.display_name', 'plan.name', 'sub.number', 'item.hostname'],
    addresses: [SERVICE_FQDN, "item.server_info_snapshot->>'publicIp'", "item.server_info_snapshot->>'privateIp'"],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'item.created_at',
  };
}

function subscriptions(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'subscriptions',
    area,
    scopes: [area === 'admin' ? 'subscriptions:admin' : 'subscriptions:read'],
    scoped: (context) =>
      ownedBy(
        from(context, SubscriptionEntity, 'sub').innerJoin(ServicePlanEntity, 'plan', 'plan.id = sub.plan_id'),
        'sub.user_id',
        context,
        area,
      ),
    select: {
      id: 'sub.id',
      title: 'sub.number',
      subtitle: area === 'admin' ? `CONCAT_WS(', ', plan.name, ${CUSTOMER_NAME})` : 'plan.name',
      number: 'sub.number',
    },
    columns: ['sub.number', 'sub.customer_order_reference', 'plan.name', SERVICE_NAMES],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'sub.created_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'subscriptions' as const,
            idColumn: 'sub.id',
            fields: ['number', 'customerOrderReference', 'planName', 'serviceNames', 'userEmail'],
          },
        }
      : {}),
  };
}

function invoices(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'invoices',
    area,
    scopes: [area === 'admin' ? 'invoices:admin' : 'invoices:read'],
    scoped: (context) => {
      const qb = from(context, InvoiceEntity, 'inv')
        .leftJoin(SubscriptionEntity, 'sub', 'sub.id = inv.subscription_id')
        // Drafts have no number: nothing to show or to jump to.
        .where('inv.invoice_number IS NOT NULL');

      if (area === 'customer') {
        qb.andWhere('inv.status IN (:...visibleStatuses)', { visibleStatuses: CUSTOMER_VISIBLE_INVOICE_STATUSES });
      }

      return ownedBy(qb, 'inv.user_id', context, area);
    },
    select: {
      id: 'inv.id',
      title: 'inv.invoice_number',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'inv.customer_order_reference',
      number: 'inv.invoice_number',
      ...(area === 'customer'
        ? {
            section: `CASE WHEN inv.status::text IN (${OPEN_OVERDUE_INVOICE_STATUSES.map((status) => `'${status}'`).join(', ')}) THEN 'open' ELSE 'history' END`,
          }
        : {}),
    },
    columns: ['inv.invoice_number', 'inv.customer_order_reference', 'sub.number'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'inv.created_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'invoices' as const,
            idColumn: 'inv.id',
            fields: ['invoiceNumber', 'subscriptionNumber', 'customerOrderReference', 'userEmail'],
          },
        }
      : {}),
  };
}

function offers(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'offers',
    area,
    scopes: [area === 'admin' ? 'offers:admin' : 'offers:read'],
    scoped: (context) => {
      const qb = from(context, OfferEntity, 'offer').where('offer.offer_number IS NOT NULL');

      if (area === 'customer') {
        qb.andWhere('offer.status IN (:...visibleStatuses)', {
          visibleStatuses: [OfferStatus.ARCHIVED, OfferStatus.ACCEPTED, OfferStatus.DECLINED, OfferStatus.EXPIRED],
        });
      }

      return ownedBy(qb, 'offer.user_id', context, area);
    },
    select: {
      id: 'offer.id',
      title: 'offer.offer_number',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'offer.customer_order_reference',
      number: 'offer.offer_number',
      ...(area === 'customer'
        ? { section: `CASE WHEN offer.status::text = '${OfferStatus.ARCHIVED}' THEN 'open' ELSE 'history' END` }
        : {}),
    },
    columns: ['offer.offer_number', 'offer.customer_order_reference'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'offer.created_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'offers' as const,
            idColumn: 'offer.id',
            fields: ['offerNumber', 'customerOrderReference', 'userEmail'],
          },
        }
      : {}),
  };
}

function projects(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'projects',
    area,
    scopes: [area === 'admin' ? 'projects:admin' : 'projects:read'],
    scoped: (context) => ownedBy(from(context, ProjectEntity, 'project'), 'project.user_id', context, area),
    select: {
      id: 'project.id',
      title: 'project.name',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'project.customer_order_reference',
    },
    columns: ['project.name', 'project.customer_order_reference'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'project.updated_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'projects' as const,
            idColumn: 'project.id',
            fields: ['name', 'description', 'customerOrderReference'],
          },
        }
      : {}),
  };
}

function projectChildren(
  type: 'tickets' | 'milestones',
  area: QuickSearchArea,
  entity: QuickSearchEntity,
  titleColumn: string,
  indexFields: string[],
): CoreQuickSearchSource {
  return {
    type,
    area,
    scopes: [`${type}:${area === 'admin' ? 'admin' : 'read'}`],
    scoped: (context) =>
      ownedBy(
        from(context, entity, 'child').innerJoin(ProjectEntity, 'project', 'project.id = child.project_id'),
        'project.user_id',
        context,
        area,
      ),
    select: { id: 'child.id', title: titleColumn, subtitle: 'project.name', parentId: 'project.id' },
    related: { scope: area === 'admin' ? 'projects:admin' : 'projects:read', fields: ['subtitle'] },
    columns: [titleColumn, ...(type === 'tickets' ? ['child.long_sha'] : [])],
    orderBy: 'child.updated_at',
    ...(area === 'admin' ? { index: { entityType: type, idColumn: 'child.id', fields: indexFields } } : {}),
  };
}

function articleOrders(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'article-orders',
    area,
    scopes: [area === 'admin' ? 'orders:admin' : 'orders:read'],
    scoped: (context) =>
      ownedBy(
        from(context, ArticleOrderEntity, 'o').where('o.tenant_id = :tenantId', { tenantId: getRequiredTenantId() }),
        'o.user_id',
        context,
        area,
      ),
    select: {
      id: 'o.id',
      title: 'o.order_number',
      subtitle:
        area === 'admin'
          ? CUSTOMER_NAME
          : "(SELECT string_agg(l.name, ', ' ORDER BY l.position) FROM billing_article_order_lines l WHERE l.order_id = o.id)",
      number: 'o.order_number',
    },
    columns: [
      'o.order_number',
      "(SELECT string_agg(CONCAT_WS(' ', l.name, l.article_number), ' ') FROM billing_article_order_lines l WHERE l.order_id = o.id)",
    ],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'o.created_at',
  };
}

function backorders(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'backorders',
    area,
    scopes: area === 'admin' ? ['subscriptions:admin', 'orders:admin'] : ['subscriptions:read'],
    scoped: (context) => {
      const qb = from(context, BackorderEntity, 'backorder').innerJoin(
        ServicePlanEntity,
        'plan',
        'plan.id = backorder.plan_id',
      );

      // Finished ones are not on the pages any more.
      qb.where('backorder.status IN (:...openStatuses)', {
        openStatuses: [BackorderStatus.PENDING, BackorderStatus.RETRYING, BackorderStatus.FULFILLING],
      });

      return ownedBy(qb, 'backorder.user_id', context, area);
    },
    select: { id: 'backorder.id', title: 'plan.name', ...(area === 'admin' ? { subtitle: CUSTOMER_NAME } : {}) },
    columns: ['plan.name'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'backorder.created_at',
  };
}

/** Catalog records: tenant rows with a name, an optional key and a page in the administration. */
function catalog(
  type: 'service-plans' | 'service-types' | 'addons' | 'scripts' | 'meters',
  entity: QuickSearchEntity,
): CoreQuickSearchSource {
  const hasKey = type !== 'service-plans';

  return {
    type,
    area: 'admin',
    scopes: ['catalog:admin'],
    scoped: ofTenant(entity, 'entry'),
    select: { id: 'entry.id', title: 'entry.name', ...(hasKey ? { subtitle: 'entry.key' } : {}) },
    columns: ['entry.name', ...(hasKey ? ['entry.key'] : [])],
    orderBy: 'entry.updated_at',
    index: { entityType: type, idColumn: 'entry.id', fields: [...(hasKey ? ['key'] : []), 'name', 'description'] },
  };
}

function documentMasters(
  type: 'document-templates' | 'document-building-blocks',
  entity: QuickSearchEntity,
): CoreQuickSearchSource {
  return {
    type,
    area: 'admin',
    scopes: ['documents:admin'],
    scoped: (context) => ofTenant(entity, 'entry')(context).andWhere('entry.archived_at IS NULL'),
    select: { id: 'entry.id', title: 'entry.name', subtitle: 'entry.number', number: 'entry.number' },
    columns: ['entry.name', 'entry.number'],
    orderBy: 'entry.updated_at',
    index: { entityType: type, idColumn: 'entry.id', fields: ['number', 'name'] },
  };
}

function shipments(area: QuickSearchArea): CoreQuickSearchSource {
  return {
    type: 'shipments',
    area,
    scopes: [area === 'admin' ? 'inventory:admin' : 'orders:read'],
    scoped: (context) => {
      const qb = ofTenant(ShipmentEntity, 'shipment')(context);

      // Customers see a shipment once it is on its way.
      if (area === 'customer') {
        qb.andWhere('shipment.status IN (:...dispatched)', { dispatched: [...DISPATCHED_SHIPMENT_STATUSES] });
      }

      return ownedBy(qb, 'shipment.user_id', context, area);
    },
    select: {
      id: 'shipment.id',
      title: 'shipment.shipment_number',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'shipment.tracking_number',
      number: 'shipment.shipment_number',
    },
    columns: ['shipment.shipment_number', 'shipment.tracking_number'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'shipment.created_at',
  };
}

/** Own accounts at cloud, domain and DNS providers; administration hits open the customer's profile. */
function providerAccounts(
  type: 'cloud-accounts' | 'dns-accounts',
  entity: QuickSearchEntity,
  providerColumn: string,
): CoreQuickSearchSource[] {
  return customerRecords({
    type,
    scope: 'cloud_accounts',
    entity,
    alias: 'account',
    select: { id: 'account.id', title: 'account.name' },
    columns: ['account.name', providerColumn],
    orderBy: 'account.updated_at',
  }).map((source) =>
    source.area === 'admin'
      ? {
          ...source,
          select: { ...source.select, parentId: 'customer.id' },
          related: { scope: 'customer_profile:admin', fields: ['subtitle', 'parentId'] },
        }
      : source,
  );
}

/**
 * Everything the core finds; add-on modules add their kinds (`BillingAddonModule.quickSearch`). Customer sources ask the database directly: they only cover the rows of one
 * account, and the index does not know the owner of tickets, milestones and shared documents.
 */
export const QUICK_SEARCH_SOURCES: readonly CoreQuickSearchSource[] = [
  services('customer'),
  subscriptions('customer'),
  invoices('customer'),
  offers('customer'),
  {
    type: 'documents',
    area: 'customer',
    scopes: ['documents:read'],
    // Same rows as the customer's documents page (signing party, copy recipient, shared); never drafts.
    scoped: (context) =>
      context.documents.customerQuery(context.userId ?? '') as unknown as SelectQueryBuilder<ObjectLiteral>,
    select: { id: 'document.id', title: 'document.title', subtitle: 'document.number', number: 'document.number' },
    columns: ['document.title', 'document.number'],
    orderBy: 'document.created_at',
  },
  projects('customer'),
  projectChildren('tickets', 'customer', ProjectTicketEntity, 'child.title', []),
  projectChildren('milestones', 'customer', ProjectMilestoneEntity, 'child.name', []),
  articleOrders('customer'),
  backorders('customer'),
  shipments('customer'),

  services('admin'),
  subscriptions('admin'),
  {
    type: 'customer-profiles',
    area: 'admin',
    scopes: ['customer_profile:admin'],
    scoped: (context) => {
      const qb = from(context, CustomerProfileEntity, 'profile').innerJoin(
        'users',
        'user',
        'user.id = profile.user_id',
      );

      return applyUserTenantFilter(qb, 'user');
    },
    select: {
      id: 'profile.id',
      title: `COALESCE(${companyOrPerson('profile')}, profile.customer_number)`,
      subtitle: 'profile.customer_number',
      number: 'profile.customer_number',
    },
    columns: [
      'profile.customer_number',
      'profile.company',
      'profile.first_name',
      'profile.last_name',
      'profile.email',
      'user.email',
    ],
    orderBy: 'profile.updated_at',
    index: {
      entityType: 'customer-profiles',
      idColumn: 'profile.id',
      fields: ['customerNumber', 'firstName', 'lastName', 'company', 'email', 'city', 'vatId'],
    },
  },
  invoices('admin'),
  offers('admin'),
  {
    type: 'documents',
    area: 'admin',
    scopes: ['documents:admin'],
    scoped: ofTenant(DocumentEntity, 'document'),
    select: { id: 'document.id', title: 'document.title', subtitle: 'document.number', number: 'document.number' },
    columns: ['document.title', 'document.number'],
    orderBy: 'document.created_at',
    index: { entityType: 'documents', idColumn: 'document.id', fields: ['number', 'title'] },
  },
  projects('admin'),
  projectChildren('tickets', 'admin', ProjectTicketEntity, 'child.title', ['title', 'content']),
  projectChildren('milestones', 'admin', ProjectMilestoneEntity, 'child.name', ['name', 'description']),
  articleOrders('admin'),
  backorders('admin'),
  shipments('admin'),
  {
    type: 'employee-profiles',
    area: 'admin',
    scopes: ['employee_profile:admin'],
    adminOnly: true,
    scoped: ofTenant(EmployeeProfileEntity, 'profile'),
    select: {
      id: 'profile.id',
      title: `COALESCE(${personName('profile')}, profile.employee_number)`,
      subtitle: 'profile.employee_number',
      number: 'profile.employee_number',
    },
    columns: ['profile.employee_number', 'profile.first_name', 'profile.last_name', 'profile.email'],
    orderBy: 'profile.updated_at',
    index: {
      entityType: 'employee-profiles',
      idColumn: 'profile.id',
      fields: ['employeeNumber', 'firstName', 'lastName', 'email'],
    },
  },
  {
    type: 'supplier-profiles',
    area: 'admin',
    scopes: ['supplier_profile:admin'],
    scoped: ofTenant(SupplierProfileEntity, 'profile'),
    select: {
      id: 'profile.id',
      title: `COALESCE(${companyOrPerson('profile')}, profile.supplier_number)`,
      subtitle: 'profile.supplier_number',
      number: 'profile.supplier_number',
    },
    columns: ['profile.supplier_number', 'profile.company', 'profile.first_name', 'profile.last_name', 'profile.email'],
    orderBy: 'profile.updated_at',
  },
  catalog('service-plans', ServicePlanEntity),
  catalog('service-types', ServiceTypeEntity),
  catalog('addons', AddonEntity),
  catalog('scripts', ScriptEntity),
  catalog('meters', MeterEntity),
  {
    type: 'promotions',
    area: 'admin',
    scopes: ['promotions:admin'],
    scoped: ofTenant(PromotionEntity, 'entry'),
    select: { id: 'entry.id', title: 'entry.name', subtitle: 'entry.code', number: 'entry.code' },
    columns: ['entry.name', 'entry.code'],
    orderBy: 'entry.updated_at',
    index: { entityType: 'promotions', idColumn: 'entry.id', fields: ['code', 'name', 'description'] },
  },
  documentMasters('document-templates', DocumentTemplateEntity),
  documentMasters('document-building-blocks', DocumentBuildingBlockEntity),
  {
    type: 'datev-exports',
    area: 'admin',
    scopes: ['datev:admin'],
    feature: 'datev',
    scoped: (context) => ofTenant(DatevExportEntity, 'entry')(context).andWhere('entry.file_name IS NOT NULL'),
    select: { id: 'entry.id', title: 'entry.file_name', number: 'entry.file_name' },
    columns: ['entry.file_name'],
    orderBy: 'entry.created_at',
    index: { entityType: 'datev-exports', idColumn: 'entry.id', fields: ['fileName'] },
  },
  ...providerAccounts('cloud-accounts', CustomerCloudAccountEntity, 'account.provider_id'),
  ...providerAccounts('dns-accounts', CustomerDnsAccountEntity, 'account.provider_type'),
  {
    type: 'supplier-invoices',
    area: 'admin',
    scopes: ['supplier_invoices:admin'],
    scoped: (context) =>
      from(context, SupplierInvoiceEntity, 'invoice')
        .innerJoin(SupplierProfileEntity, 'supplier', 'supplier.id = invoice.supplier_id')
        .where('supplier.tenant_id = :tenantId', { tenantId: getRequiredTenantId() }),
    select: {
      id: 'invoice.id',
      title: 'invoice.invoice_number',
      subtitle: companyOrPerson('supplier'),
      number: 'invoice.invoice_number',
    },
    related: { scope: 'supplier_profile:admin', fields: ['subtitle'] },
    columns: ['invoice.invoice_number', 'invoice.our_order_reference', 'invoice.buyer_reference'],
    orderBy: 'invoice.created_at',
  },
  {
    type: 'inventory-articles',
    area: 'admin',
    scopes: ['inventory:admin'],
    scoped: ofTenant(InventoryArticleEntity, 'article'),
    select: {
      id: 'article.id',
      title: 'article.name',
      subtitle: 'article.article_number',
      number: 'article.article_number',
    },
    columns: [
      'article.name',
      'article.article_number',
      'article.ean',
      'article.manufacturer_part_number',
      'article.supplier_article_number',
    ],
    orderBy: 'article.updated_at',
  },
  {
    type: 'inventory-warehouses',
    area: 'admin',
    scopes: ['inventory:admin'],
    scoped: ofTenant(InventoryWarehouseEntity, 'warehouse'),
    select: { id: 'warehouse.id', title: 'warehouse.name', subtitle: 'warehouse.code', number: 'warehouse.code' },
    columns: ['warehouse.name', 'warehouse.code', 'warehouse.city'],
    orderBy: 'warehouse.updated_at',
  },
  {
    type: 'vehicles',
    area: 'admin',
    scopes: ['vehicles:admin'],
    scoped: ofTenant(VehicleEntity, 'vehicle'),
    select: {
      id: 'vehicle.id',
      title: 'vehicle.license_plate',
      subtitle: "CONCAT_WS(' ', vehicle.make, vehicle.model)",
      number: 'vehicle.vehicle_number',
    },
    columns: [
      'vehicle.license_plate',
      "REPLACE(REPLACE(vehicle.license_plate, ' ', ''), '-', '')",
      'vehicle.vehicle_number',
      'vehicle.vin',
      'vehicle.make',
      'vehicle.model',
    ],
    orderBy: 'vehicle.updated_at',
  },
  {
    type: 'users',
    area: 'admin',
    scopes: ['users:admin'],
    scoped: (context) =>
      ofTenant(
        UserEntity,
        'account',
      )(context).leftJoin(CustomerProfileEntity, 'profile', 'profile.user_id = account.id'),
    select: { id: 'account.id', title: 'account.email', subtitle: 'profile.customer_number', parentId: 'profile.id' },
    related: { scope: 'customer_profile:admin', fields: ['subtitle', 'parentId'] },
    columns: ['account.email'],
    orderBy: 'account.created_at',
    index: { entityType: 'users', idColumn: 'account.id', fields: ['email'] },
  },
];
