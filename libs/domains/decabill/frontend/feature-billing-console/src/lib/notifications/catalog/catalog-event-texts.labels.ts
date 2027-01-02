import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function catalogEventTexts(): WebhookEventTexts {
  return {
    'addon.activated': {
      label: $localize`:@@webhookEvent-addon-activated-label:Add-on activated`,
      description: $localize`:@@webhookEvent-addon-activated-description:An add-on was activated on a subscription.`,
    },
    'addon.collection_failed': {
      label: $localize`:@@webhookEvent-addon-collection_failed-label:Add-on data collection failed`,
      description: $localize`:@@webhookEvent-addon-collection_failed-description:Information for an active add-on of a subscription could not be collected from its service.`,
    },
    'addon.created': {
      label: $localize`:@@webhookEvent-addon-created-label:Add-on created`,
      description: $localize`:@@webhookEvent-addon-created-description:An add-on was added to the catalog.`,
    },
    'addon.deactivated': {
      label: $localize`:@@webhookEvent-addon-deactivated-label:Add-on deactivated`,
      description: $localize`:@@webhookEvent-addon-deactivated-description:An add-on was deactivated on a subscription.`,
    },
    'addon.deleted': {
      label: $localize`:@@webhookEvent-addon-deleted-label:Add-on deleted`,
      description: $localize`:@@webhookEvent-addon-deleted-description:An add-on was removed from the catalog.`,
    },
    'addon.meter_attached': {
      label: $localize`:@@webhookEvent-addon-meter_attached-label:Meter attached to add-on`,
      description: $localize`:@@webhookEvent-addon-meter_attached-description:A usage meter was attached to an add-on.`,
    },
    'addon.meter_detached': {
      label: $localize`:@@webhookEvent-addon-meter_detached-label:Meter detached from add-on`,
      description: $localize`:@@webhookEvent-addon-meter_detached-description:A usage meter was detached from an add-on.`,
    },
    'addon.meter_updated': {
      label: $localize`:@@webhookEvent-addon-meter_updated-label:Add-on meter updated`,
      description: $localize`:@@webhookEvent-addon-meter_updated-description:The pricing of a usage meter attached to an add-on was changed.`,
    },
    'addon.provision_failed': {
      label: $localize`:@@webhookEvent-addon-provision_failed-label:Add-on provisioning failed`,
      description: $localize`:@@webhookEvent-addon-provision_failed-description:An add-on could not be set up for a subscription.`,
    },
    'addon.teardown_failed': {
      label: $localize`:@@webhookEvent-addon-teardown_failed-label:Add-on teardown failed`,
      description: $localize`:@@webhookEvent-addon-teardown_failed-description:An add-on could not be removed from a subscription's service.`,
    },
    'addon.action_performed': {
      label: $localize`:@@webhookEvent-addon-action_performed-label:Add-on action performed`,
      description: $localize`:@@webhookEvent-addon-action_performed-description:An action of a module add-on was performed on a service (e.g. a container restart, a scan or a firewall change).`,
    },
    'addon.notice': {
      label: $localize`:@@webhookEvent-addon-notice-label:Module notice`,
      description: $localize`:@@webhookEvent-addon-notice-description:An add-on, provider, stack or script module reported a state change of a service (e.g. pending security updates or outdated virus signatures).`,
    },
    'addon.notice_resolved': {
      label: $localize`:@@webhookEvent-addon-notice_resolved-label:Module notice resolved`,
      description: $localize`:@@webhookEvent-addon-notice_resolved-description:A condition a module notice reported is over (e.g. the virus scanner runs again or no security updates are pending anymore).`,
    },
    'addon.updated': {
      label: $localize`:@@webhookEvent-addon-updated-label:Add-on updated`,
      description: $localize`:@@webhookEvent-addon-updated-description:An add-on in the catalog was changed.`,
    },
    'service_plan.allowed_os_images_changed': {
      label: $localize`:@@webhookEvent-service_plan-allowed_os_images_changed-label:Service plan allowed operating systems changed`,
      description: $localize`:@@webhookEvent-service_plan-allowed_os_images_changed-description:Sent when the operating system images allowed for a service plan, or the customer's operating system choice, are changed.`,
    },
    'service_plan.allowed_providers_changed': {
      label: $localize`:@@webhookEvent-service_plan-allowed_providers_changed-label:Service plan allowed providers changed`,
      description: $localize`:@@webhookEvent-service_plan-allowed_providers_changed-description:Sent when the providers allowed for a service plan, or the customer's provider choice, are changed.`,
    },
    'service_plan.created': {
      label: $localize`:@@webhookEvent-service_plan-created-label:Service plan created`,
      description: $localize`:@@webhookEvent-service_plan-created-description:Sent when a service plan is created in the catalog.`,
    },
    'service_plan.deleted': {
      label: $localize`:@@webhookEvent-service_plan-deleted-label:Service plan deleted`,
      description: $localize`:@@webhookEvent-service_plan-deleted-description:Sent when a service plan is deleted from the catalog.`,
    },
    'service_plan.meter_attached': {
      label: $localize`:@@webhookEvent-service_plan-meter_attached-label:Meter attached to service plan`,
      description: $localize`:@@webhookEvent-service_plan-meter_attached-description:Sent when a usage meter is attached to a service plan.`,
    },
    'service_plan.meter_detached': {
      label: $localize`:@@webhookEvent-service_plan-meter_detached-label:Meter detached from service plan`,
      description: $localize`:@@webhookEvent-service_plan-meter_detached-description:Sent when a usage meter is removed from a service plan.`,
    },
    'service_plan.meter_updated': {
      label: $localize`:@@webhookEvent-service_plan-meter_updated-label:Service plan meter updated`,
      description: $localize`:@@webhookEvent-service_plan-meter_updated-description:Sent when the settings of a usage meter attached to a service plan are changed.`,
    },
    'service_plan.price_recalculated': {
      label: $localize`:@@webhookEvent-service_plan-price_recalculated-label:Service plan price recalculated`,
      description: $localize`:@@webhookEvent-service_plan-price_recalculated-description:Sent when the price of a service plan is recalculated, for example by a scheduled price adjustment.`,
    },
    'service_plan.updated': {
      label: $localize`:@@webhookEvent-service_plan-updated-label:Service plan updated`,
      description: $localize`:@@webhookEvent-service_plan-updated-description:Sent when the settings of a service plan are changed.`,
    },
    'service_type.allowed_providers_changed': {
      label: $localize`:@@webhookEvent-service_type-allowed_providers_changed-label:Service type allowed providers changed`,
      description: $localize`:@@webhookEvent-service_type-allowed_providers_changed-description:Sent when the providers allowed for a service type are changed.`,
    },
    'service_type.created': {
      label: $localize`:@@webhookEvent-service_type-created-label:Service type created`,
      description: $localize`:@@webhookEvent-service_type-created-description:Sent when a service type is created in the catalog.`,
    },
    'service_type.deleted': {
      label: $localize`:@@webhookEvent-service_type-deleted-label:Service type deleted`,
      description: $localize`:@@webhookEvent-service_type-deleted-description:Sent when a service type is deleted from the catalog.`,
    },
    'service_type.meter_attached': {
      label: $localize`:@@webhookEvent-service_type-meter_attached-label:Meter attached to service type`,
      description: $localize`:@@webhookEvent-service_type-meter_attached-description:Sent when a usage meter is attached to a service type.`,
    },
    'service_type.meter_detached': {
      label: $localize`:@@webhookEvent-service_type-meter_detached-label:Meter detached from service type`,
      description: $localize`:@@webhookEvent-service_type-meter_detached-description:Sent when a usage meter is removed from a service type.`,
    },
    'service_type.meter_updated': {
      label: $localize`:@@webhookEvent-service_type-meter_updated-label:Service type meter updated`,
      description: $localize`:@@webhookEvent-service_type-meter_updated-description:Sent when the settings of a usage meter attached to a service type are changed.`,
    },
    'service_type.updated': {
      label: $localize`:@@webhookEvent-service_type-updated-label:Service type updated`,
      description: $localize`:@@webhookEvent-service_type-updated-description:Sent when the settings of a service type are changed.`,
    },
  };
}
