import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function vehiclesEventTexts(): WebhookEventTexts {
  return {
    'vehicle.accident.created': {
      label: $localize`:@@webhookEvent-vehicle-accident-created-label:Vehicle accident recorded`,
      description: $localize`:@@webhookEvent-vehicle-accident-created-description:Sent when an accident of a vehicle is recorded.`,
    },
    'vehicle.accident.deleted': {
      label: $localize`:@@webhookEvent-vehicle-accident-deleted-label:Vehicle accident deleted`,
      description: $localize`:@@webhookEvent-vehicle-accident-deleted-description:Sent when an accident record of a vehicle is deleted.`,
    },
    'vehicle.accident.updated': {
      label: $localize`:@@webhookEvent-vehicle-accident-updated-label:Vehicle accident updated`,
      description: $localize`:@@webhookEvent-vehicle-accident-updated-description:Sent when an accident record of a vehicle is changed.`,
    },
    'vehicle.attachment.created': {
      label: $localize`:@@webhookEvent-vehicle-attachment-created-label:Vehicle attachment uploaded`,
      description: $localize`:@@webhookEvent-vehicle-attachment-created-description:Sent when a file is attached to a vehicle or one of its records.`,
    },
    'vehicle.attachment.deleted': {
      label: $localize`:@@webhookEvent-vehicle-attachment-deleted-label:Vehicle attachment deleted`,
      description: $localize`:@@webhookEvent-vehicle-attachment-deleted-description:Sent when a file attached to a vehicle or one of its records is deleted.`,
    },
    'vehicle.created': {
      label: $localize`:@@webhookEvent-vehicle-created-label:Vehicle created`,
      description: $localize`:@@webhookEvent-vehicle-created-description:Sent when a vehicle is added to the fleet.`,
    },
    'vehicle.deleted': {
      label: $localize`:@@webhookEvent-vehicle-deleted-label:Vehicle deleted`,
      description: $localize`:@@webhookEvent-vehicle-deleted-description:Sent when a vehicle is deleted from the fleet.`,
    },
    'vehicle.fuel_entry.created': {
      label: $localize`:@@webhookEvent-vehicle-fuel_entry-created-label:Fuel entry recorded`,
      description: $localize`:@@webhookEvent-vehicle-fuel_entry-created-description:Sent when a fuel entry is recorded for a vehicle.`,
    },
    'vehicle.fuel_entry.updated': {
      label: $localize`:@@webhookEvent-vehicle-fuel_entry-updated-label:Fuel entry updated`,
      description: $localize`:@@webhookEvent-vehicle-fuel_entry-updated-description:Sent when the notes or supplier invoice of a fuel entry are changed.`,
    },
    'vehicle.fuel_entry.voided': {
      label: $localize`:@@webhookEvent-vehicle-fuel_entry-voided-label:Fuel entry voided`,
      description: $localize`:@@webhookEvent-vehicle-fuel_entry-voided-description:Sent when a fuel entry of a vehicle is voided.`,
    },
    'vehicle.licence_check.created': {
      label: $localize`:@@webhookEvent-vehicle-licence_check-created-label:Licence check recorded`,
      description: $localize`:@@webhookEvent-vehicle-licence_check-created-description:Sent when a driving licence check of a driver is recorded.`,
    },
    'vehicle.licence_check.deleted': {
      label: $localize`:@@webhookEvent-vehicle-licence_check-deleted-label:Licence check deleted`,
      description: $localize`:@@webhookEvent-vehicle-licence_check-deleted-description:Sent when a recorded driving licence check is deleted.`,
    },
    'vehicle.licence_check.due': {
      label: $localize`:@@webhookEvent-vehicle-licence_check-due-label:Licence check due`,
      description: $localize`:@@webhookEvent-vehicle-licence_check-due-description:Sent when the next driving licence check of a driver is coming up.`,
    },
    'vehicle.licence_check.overdue': {
      label: $localize`:@@webhookEvent-vehicle-licence_check-overdue-label:Licence check overdue`,
      description: $localize`:@@webhookEvent-vehicle-licence_check-overdue-description:Sent when the driving licence check of a driver is past its due date.`,
    },
    'vehicle.maintenance.completed': {
      label: $localize`:@@webhookEvent-vehicle-maintenance-completed-label:Vehicle maintenance completed`,
      description: $localize`:@@webhookEvent-vehicle-maintenance-completed-description:Sent when a maintenance of a vehicle is recorded as completed.`,
    },
    'vehicle.maintenance.created': {
      label: $localize`:@@webhookEvent-vehicle-maintenance-created-label:Vehicle maintenance item created`,
      description: $localize`:@@webhookEvent-vehicle-maintenance-created-description:Sent when a maintenance item is created for a vehicle.`,
    },
    'vehicle.maintenance.deleted': {
      label: $localize`:@@webhookEvent-vehicle-maintenance-deleted-label:Vehicle maintenance item deleted`,
      description: $localize`:@@webhookEvent-vehicle-maintenance-deleted-description:Sent when a maintenance item of a vehicle is deleted.`,
    },
    'vehicle.maintenance.due': {
      label: $localize`:@@webhookEvent-vehicle-maintenance-due-label:Vehicle maintenance due`,
      description: $localize`:@@webhookEvent-vehicle-maintenance-due-description:Sent when a maintenance of a vehicle enters its lead time.`,
    },
    'vehicle.maintenance.overdue': {
      label: $localize`:@@webhookEvent-vehicle-maintenance-overdue-label:Vehicle maintenance overdue`,
      description: $localize`:@@webhookEvent-vehicle-maintenance-overdue-description:Sent when a maintenance of a vehicle is past its due date or mileage.`,
    },
    'vehicle.maintenance.updated': {
      label: $localize`:@@webhookEvent-vehicle-maintenance-updated-label:Vehicle maintenance item updated`,
      description: $localize`:@@webhookEvent-vehicle-maintenance-updated-description:Sent when a maintenance item of a vehicle is changed.`,
    },
    'vehicle.maintenance_record.deleted': {
      label: $localize`:@@webhookEvent-vehicle-maintenance_record-deleted-label:Vehicle maintenance entry deleted`,
      description: $localize`:@@webhookEvent-vehicle-maintenance_record-deleted-description:Sent when a recorded maintenance entry of a vehicle is deleted.`,
    },
    'vehicle.trip.created': {
      label: $localize`:@@webhookEvent-vehicle-trip-created-label:Trip recorded`,
      description: $localize`:@@webhookEvent-vehicle-trip-created-description:Sent when a trip is recorded in the logbook of a vehicle.`,
    },
    'vehicle.trip.updated': {
      label: $localize`:@@webhookEvent-vehicle-trip-updated-label:Trip updated`,
      description: $localize`:@@webhookEvent-vehicle-trip-updated-description:Sent when a trip in the logbook of a vehicle is changed.`,
    },
    'vehicle.trip.voided': {
      label: $localize`:@@webhookEvent-vehicle-trip-voided-label:Trip voided`,
      description: $localize`:@@webhookEvent-vehicle-trip-voided-description:Sent when a trip in the logbook of a vehicle is voided.`,
    },
    'vehicle.updated': {
      label: $localize`:@@webhookEvent-vehicle-updated-label:Vehicle updated`,
      description: $localize`:@@webhookEvent-vehicle-updated-description:Sent when the details of a vehicle are changed.`,
    },
  };
}
