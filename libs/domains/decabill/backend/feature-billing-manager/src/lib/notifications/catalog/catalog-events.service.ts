import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { AddonEntity } from '../../entities/addon.entity';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';

@Injectable()
export class CatalogEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  // ---- Catalog, promotions, drafts and master data (allowlist payloads: ids and metadata only) ----

  /** Catalog service type CRUD; never the provider config, schema or defaults. */
  publishServiceType(
    type: 'service_type.created' | 'service_type.updated' | 'service_type.deleted',
    serviceType: { id: string; key?: string | null; name?: string | null; isActive?: boolean | null },
  ): void {
    this.events.publish(type, {
      id: serviceType.id,
      key: serviceType.key ?? null,
      name: serviceType.name ?? null,
      isActive: serviceType.isActive ?? null,
    });
  }

  /** Catalog service plan CRUD; never provider config defaults, prices or descriptions. */
  publishServicePlan(
    type: 'service_plan.created' | 'service_plan.updated' | 'service_plan.deleted',
    plan: Pick<ServicePlanEntity, 'id'> &
      Partial<Pick<ServicePlanEntity, 'name' | 'serviceTypeId' | 'isActive' | 'billingIntervalType' | 'billInAdvance'>>,
  ): void {
    this.events.publish(type, {
      id: plan.id,
      name: plan.name ?? null,
      serviceTypeId: plan.serviceTypeId ?? null,
      isActive: plan.isActive ?? null,
      billingIntervalType: plan.billingIntervalType ?? null,
      billInAdvance: plan.billInAdvance ?? null,
    });
  }

  /** Catalog addon CRUD; never scripts, config schema or default values. */
  publishCatalogAddon(
    type: 'addon.created' | 'addon.updated' | 'addon.deleted',
    addon: Pick<AddonEntity, 'id'> &
      Partial<Pick<AddonEntity, 'key' | 'name' | 'implementationType' | 'isActive' | 'priceIntervalType'>>,
  ): void {
    this.events.publish(type, {
      id: addon.id,
      key: addon.key ?? null,
      name: addon.name ?? null,
      implementationType: addon.implementationType ?? null,
      isActive: addon.isActive ?? null,
      billingIntervalType: addon.priceIntervalType ?? null,
    });
  }

  publishServicePlanPriceRecalculated(
    servicePlan: Pick<ServicePlanEntity, 'id' | 'name'>,
    context: {
      runDate: string;
      oldPeriodPriceNet?: number | null;
      newPeriodPriceNet?: number | null;
      subscriptionsAffected?: number;
    },
  ): void {
    this.events.publish('service_plan.price_recalculated', {
      servicePlanId: servicePlan.id,
      servicePlanName: servicePlan.name,
      runDate: context.runDate,
      oldPeriodPriceNet: context.oldPeriodPriceNet ?? null,
      newPeriodPriceNet: context.newPeriodPriceNet ?? null,
      subscriptionsAffected: context.subscriptionsAffected ?? null,
    });
  }

  publishServiceTypeAllowedProvidersChanged(payload: {
    serviceTypeId: string;
    serviceTypeKey: string;
    tenantId: string;
    previousPrimary: string | null;
    previousAllowedProviders: string[];
    nextPrimary: string | null;
    nextAllowedProviders: string[];
  }): void {
    this.events.publish('service_type.allowed_providers_changed', {
      serviceTypeId: payload.serviceTypeId,
      serviceTypeKey: payload.serviceTypeKey,
      tenantId: payload.tenantId,
      previousPrimary: payload.previousPrimary,
      previousAllowedProviders: payload.previousAllowedProviders,
      nextPrimary: payload.nextPrimary,
      nextAllowedProviders: payload.nextAllowedProviders,
    });
  }

  publishServicePlanAllowedProvidersChanged(payload: {
    servicePlanId: string;
    servicePlanName: string;
    tenantId: string;
    serviceTypeId: string | null;
    previousAllowCustomerProviderSelection: boolean;
    previousAllowedProviders: string[];
    nextAllowCustomerProviderSelection: boolean;
    nextAllowedProviders: string[];
  }): void {
    this.events.publish('service_plan.allowed_providers_changed', {
      servicePlanId: payload.servicePlanId,
      servicePlanName: payload.servicePlanName,
      tenantId: payload.tenantId,
      serviceTypeId: payload.serviceTypeId,
      previousAllowCustomerProviderSelection: payload.previousAllowCustomerProviderSelection,
      previousAllowedProviders: payload.previousAllowedProviders,
      nextAllowCustomerProviderSelection: payload.nextAllowCustomerProviderSelection,
      nextAllowedProviders: payload.nextAllowedProviders,
    });
  }

  /** Customer OS image selection or the allowed OS images of a plan changed (catalog ids only). */
  publishServicePlanAllowedOsImagesChanged(payload: {
    servicePlanId: string;
    servicePlanName: string;
    tenantId: string;
    serviceTypeId: string | null;
    previousAllowCustomerOsImageSelection: boolean;
    previousAllowedOsImages: string[];
    nextAllowCustomerOsImageSelection: boolean;
    nextAllowedOsImages: string[];
  }): void {
    this.events.publish('service_plan.allowed_os_images_changed', {
      servicePlanId: payload.servicePlanId,
      servicePlanName: payload.servicePlanName,
      tenantId: payload.tenantId,
      serviceTypeId: payload.serviceTypeId,
      previousAllowCustomerOsImageSelection: payload.previousAllowCustomerOsImageSelection,
      previousAllowedOsImages: payload.previousAllowedOsImages,
      nextAllowCustomerOsImageSelection: payload.nextAllowCustomerOsImageSelection,
      nextAllowedOsImages: payload.nextAllowedOsImages,
    });
  }
}
