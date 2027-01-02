import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function profilesEventTexts(): WebhookEventTexts {
  return {
    'customer_profile.created': {
      label: $localize`:@@webhookEvent-customer_profile-created-label:Customer profile created`,
      description: $localize`:@@webhookEvent-customer_profile-created-description:A customer profile was created.`,
    },
    'customer_profile.custom_data_added': {
      label: $localize`:@@webhookEvent-customer_profile-custom_data_added-label:Customer custom data added`,
      description: $localize`:@@webhookEvent-customer_profile-custom_data_added-description:A custom data entry was added to a customer profile.`,
    },
    'customer_profile.custom_data_deleted': {
      label: $localize`:@@webhookEvent-customer_profile-custom_data_deleted-label:Customer custom data deleted`,
      description: $localize`:@@webhookEvent-customer_profile-custom_data_deleted-description:A custom data entry was removed from a customer profile.`,
    },
    'customer_profile.custom_data_updated': {
      label: $localize`:@@webhookEvent-customer_profile-custom_data_updated-label:Customer custom data updated`,
      description: $localize`:@@webhookEvent-customer_profile-custom_data_updated-description:A custom data entry of a customer profile was changed.`,
    },
    'customer_profile.deleted': {
      label: $localize`:@@webhookEvent-customer_profile-deleted-label:Customer profile deleted`,
      description: $localize`:@@webhookEvent-customer_profile-deleted-description:A customer profile was deleted.`,
    },
    'customer_profile.updated': {
      label: $localize`:@@webhookEvent-customer_profile-updated-label:Customer profile updated`,
      description: $localize`:@@webhookEvent-customer_profile-updated-description:A customer profile was changed, for example its details, currency or VAT ID validation.`,
    },
    'customer_reference.created': {
      label: $localize`:@@webhookEvent-customer_reference-created-label:Customer reference registered`,
      description: $localize`:@@webhookEvent-customer_reference-created-description:Sent when a reference of a customer (purchase order, contract, project or buyer reference) is registered.`,
    },
    'customer_reference.deleted': {
      label: $localize`:@@webhookEvent-customer_reference-deleted-label:Customer reference deleted`,
      description: $localize`:@@webhookEvent-customer_reference-deleted-description:Sent when an unused reference of a customer is deleted.`,
    },
    'customer_reference.updated': {
      label: $localize`:@@webhookEvent-customer_reference-updated-label:Customer reference updated`,
      description: $localize`:@@webhookEvent-customer_reference-updated-description:Sent when the date, validity or label of a customer reference changes.`,
    },
    'customer_trust.level_changed': {
      label: $localize`:@@webhookEvent-customer_trust-level_changed-label:Customer trust level changed`,
      description: $localize`:@@webhookEvent-customer_trust-level_changed-description:The trust score of a customer moved to a different trust level.`,
    },
    'employee_profile.created': {
      label: $localize`:@@webhookEvent-employee_profile-created-label:Employee profile created`,
      description: $localize`:@@webhookEvent-employee_profile-created-description:Sent when an employee profile is created for an admin or manager account.`,
    },
    'employee_profile.custom_data_added': {
      label: $localize`:@@webhookEvent-employee_profile-custom_data_added-label:Employee custom data added`,
      description: $localize`:@@webhookEvent-employee_profile-custom_data_added-description:Sent when a custom data entry is added to an employee profile.`,
    },
    'employee_profile.custom_data_deleted': {
      label: $localize`:@@webhookEvent-employee_profile-custom_data_deleted-label:Employee custom data deleted`,
      description: $localize`:@@webhookEvent-employee_profile-custom_data_deleted-description:Sent when a custom data entry is deleted from an employee profile.`,
    },
    'employee_profile.custom_data_updated': {
      label: $localize`:@@webhookEvent-employee_profile-custom_data_updated-label:Employee custom data updated`,
      description: $localize`:@@webhookEvent-employee_profile-custom_data_updated-description:Sent when a custom data entry of an employee profile is changed.`,
    },
    'employee_profile.deleted': {
      label: $localize`:@@webhookEvent-employee_profile-deleted-label:Employee profile deleted`,
      description: $localize`:@@webhookEvent-employee_profile-deleted-description:Sent when an employee profile is deleted.`,
    },
    'employee_profile.updated': {
      label: $localize`:@@webhookEvent-employee_profile-updated-label:Employee profile updated`,
      description: $localize`:@@webhookEvent-employee_profile-updated-description:Sent when the details of an employee profile are changed.`,
    },
  };
}
