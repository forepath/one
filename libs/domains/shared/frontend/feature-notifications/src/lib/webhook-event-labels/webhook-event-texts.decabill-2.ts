import type { WebhookEventText } from './webhook-event-text.types';

/** Decabill webhook event texts (part 2). Built lazily by the caller so `$localize` runs after translations load. */
export function decabillWebhookEventTextsPart2(): Record<string, WebhookEventText> {
  return {
    'document.created': {
      label: $localize`:@@webhookEvent-document-created-label:Document created`,
      description: $localize`:@@webhookEvent-document-created-description:Sent when a signable document (draft) is created.`,
    },
    'document.updated': {
      label: $localize`:@@webhookEvent-document-updated-label:Document updated`,
      description: $localize`:@@webhookEvent-document-updated-description:Sent when a draft document is changed.`,
    },
    'document.deleted': {
      label: $localize`:@@webhookEvent-document-deleted-label:Document deleted`,
      description: $localize`:@@webhookEvent-document-deleted-description:Sent when a draft document is deleted.`,
    },
    'document.sent': {
      label: $localize`:@@webhookEvent-document-sent-label:Document sent for signature`,
      description: $localize`:@@webhookEvent-document-sent-description:Sent when a document is frozen, archived and the first signers are invited.`,
    },
    'document.completed': {
      label: $localize`:@@webhookEvent-document-completed-label:Document completed`,
      description: $localize`:@@webhookEvent-document-completed-description:Sent when every signer signed and the final signed PDF with its protocol pages was archived.`,
    },
    'document.declined': {
      label: $localize`:@@webhookEvent-document-declined-label:Document declined`,
      description: $localize`:@@webhookEvent-document-declined-description:Sent when a signer declines a document; it will not be completed.`,
    },
    'document.voided': {
      label: $localize`:@@webhookEvent-document-voided-label:Document voided`,
      description: $localize`:@@webhookEvent-document-voided-description:Sent when the sender withdraws a document; its signing links become invalid.`,
    },
    'document.expired': {
      label: $localize`:@@webhookEvent-document-expired-label:Document expired`,
      description: $localize`:@@webhookEvent-document-expired-description:Sent when a document was not signed by everyone before its deadline.`,
    },
    'document.delivered': {
      label: $localize`:@@webhookEvent-document-delivered-label:Signed document delivered`,
      description: $localize`:@@webhookEvent-document-delivered-description:Sent when the final signed document was sent to the customer by email or letter.`,
    },
    'document.party.invited': {
      label: $localize`:@@webhookEvent-document-party-invited-label:Signer invited`,
      description: $localize`:@@webhookEvent-document-party-invited-description:Sent when a party is invited to sign a document.`,
    },
    'document.party.viewed': {
      label: $localize`:@@webhookEvent-document-party-viewed-label:Document opened by a signer`,
      description: $localize`:@@webhookEvent-document-party-viewed-description:Sent when an invited signer opens a document for the first time.`,
    },
    'document.party.signed': {
      label: $localize`:@@webhookEvent-document-party-signed-label:Document signed by a party`,
      description: $localize`:@@webhookEvent-document-party-signed-description:Sent when a party signs a document (electronically or on paper).`,
    },
    'document.party.declined': {
      label: $localize`:@@webhookEvent-document-party-declined-label:Signature declined by a party`,
      description: $localize`:@@webhookEvent-document-party-declined-description:Sent when a party declines to sign a document.`,
    },
    'document_template.version_published': {
      label: $localize`:@@webhookEvent-document_template-version_published-label:Document template version published`,
      description: $localize`:@@webhookEvent-document_template-version_published-description:Sent when a new version of a document template is published and archived.`,
    },
    'document_building_block.version_published': {
      label: $localize`:@@webhookEvent-document_building_block-version_published-label:Building block version published`,
      description: $localize`:@@webhookEvent-document_building_block-version_published-description:Sent when a new version of a text building block is published.`,
    },
    'interconnect_network.created': {
      label: $localize`:@@webhookEvent-interconnect_network-created-label:Interconnect network created`,
      description: $localize`:@@webhookEvent-interconnect_network-created-description:Sent when a customer creates a private Interconnect network.`,
    },
    'interconnect_network.updated': {
      label: $localize`:@@webhookEvent-interconnect_network-updated-label:Interconnect network updated`,
      description: $localize`:@@webhookEvent-interconnect_network-updated-description:Sent when the name, defaults or routing of an Interconnect network are changed.`,
    },
    'interconnect_network.deleted': {
      label: $localize`:@@webhookEvent-interconnect_network-deleted-label:Interconnect network deleted`,
      description: $localize`:@@webhookEvent-interconnect_network-deleted-description:Sent when an Interconnect network is deleted together with its members and links.`,
    },
    'interconnect_member.joined': {
      label: $localize`:@@webhookEvent-interconnect_member-joined-label:Interconnect member joined`,
      description: $localize`:@@webhookEvent-interconnect_member-joined-description:Sent when a server finished joining an Interconnect network or an external device was added.`,
    },
    'interconnect_member.left': {
      label: $localize`:@@webhookEvent-interconnect_member-left-label:Interconnect member left`,
      description: $localize`:@@webhookEvent-interconnect_member-left-description:Sent when a server or external device left an Interconnect network.`,
    },
    'interconnect_member.failed': {
      label: $localize`:@@webhookEvent-interconnect_member-failed-label:Interconnect member failed`,
      description: $localize`:@@webhookEvent-interconnect_member-failed-description:Sent when a server could not join its Interconnect network.`,
    },
    'interconnect_link.up': {
      label: $localize`:@@webhookEvent-interconnect_link-up-label:Interconnect link up`,
      description: $localize`:@@webhookEvent-interconnect_link-up-description:Sent when a link between two members of an Interconnect network comes up.`,
    },
    'interconnect_link.down': {
      label: $localize`:@@webhookEvent-interconnect_link-down-label:Interconnect link down`,
      description: $localize`:@@webhookEvent-interconnect_link-down-description:Sent when a link between two members of an Interconnect network goes down.`,
    },
    'interconnect_peering.requested': {
      label: $localize`:@@webhookEvent-interconnect_peering-requested-label:Interconnect peering requested`,
      description: $localize`:@@webhookEvent-interconnect_peering-requested-description:Sent when a peering invitation is created for an Interconnect network.`,
    },
    'interconnect_peering.accepted': {
      label: $localize`:@@webhookEvent-interconnect_peering-accepted-label:Interconnect peering accepted`,
      description: $localize`:@@webhookEvent-interconnect_peering-accepted-description:Sent to both network owners when a peering invitation is accepted.`,
    },
    'interconnect_peering.revoked': {
      label: $localize`:@@webhookEvent-interconnect_peering-revoked-label:Interconnect peering revoked`,
      description: $localize`:@@webhookEvent-interconnect_peering-revoked-description:Sent to both network owners when a peering is revoked.`,
    },
    'app_installation.installed': {
      label: $localize`:@@webhookEvent-app_installation-installed-label:Application installed`,
      description: $localize`:@@webhookEvent-app_installation-installed-description:Sent when an application of the Application Store was installed on a service.`,
    },
    'app_installation.updated': {
      label: $localize`:@@webhookEvent-app_installation-updated-label:Application updated`,
      description: $localize`:@@webhookEvent-app_installation-updated-description:Sent when an application was updated, reconfigured or redeployed.`,
    },
    'app_installation.uninstalled': {
      label: $localize`:@@webhookEvent-app_installation-uninstalled-label:Application removed`,
      description: $localize`:@@webhookEvent-app_installation-uninstalled-description:Sent when an application was removed from a service.`,
    },
    'app_installation.failed': {
      label: $localize`:@@webhookEvent-app_installation-failed-label:Application failed`,
      description: $localize`:@@webhookEvent-app_installation-failed-description:Sent when an install, update or change of an application failed or it stopped running.`,
    },
    'app_installation.taken_down': {
      label: $localize`:@@webhookEvent-app_installation-taken_down-label:Application version withdrawn`,
      description: $localize`:@@webhookEvent-app_installation-taken_down-description:Sent when the publisher withdrew the installed version of an application.`,
    },
    'app_repository.synced': {
      label: $localize`:@@webhookEvent-app_repository-synced-label:Template repository fetched`,
      description: $localize`:@@webhookEvent-app_repository-synced-description:Sent when a template repository of the Application Store was fetched and verified.`,
    },
    'app_repository.sync_failed': {
      label: $localize`:@@webhookEvent-app_repository-sync_failed-label:Template repository fetch failed`,
      description: $localize`:@@webhookEvent-app_repository-sync_failed-description:Sent when a template repository could not be fetched or its signature did not verify.`,
    },
    'backup.completed': {
      label: $localize`:@@webhookEvent-backup-completed-label:Backup completed`,
      description: $localize`:@@webhookEvent-backup-completed-description:Sent when a backup of a service was completed.`,
    },
    'backup.failed': {
      label: $localize`:@@webhookEvent-backup-failed-label:Backup failed`,
      description: $localize`:@@webhookEvent-backup-failed-description:Sent when a backup of a service failed.`,
    },
    'backup.overdue': {
      label: $localize`:@@webhookEvent-backup-overdue-label:Backup overdue`,
      description: $localize`:@@webhookEvent-backup-overdue-description:Sent when a backup plan has had no usable backup for longer than its schedule allows.`,
    },
    'backup_restore.completed': {
      label: $localize`:@@webhookEvent-backup_restore-completed-label:Restore completed`,
      description: $localize`:@@webhookEvent-backup_restore-completed-description:Sent when a backup was restored to a service.`,
    },
    'backup_restore.failed': {
      label: $localize`:@@webhookEvent-backup_restore-failed-label:Restore failed`,
      description: $localize`:@@webhookEvent-backup_restore-failed-description:Sent when restoring a backup to a service failed.`,
    },
    'backup_target.missing': {
      label: $localize`:@@webhookEvent-backup_target-missing-label:Backup target missing`,
      description: $localize`:@@webhookEvent-backup_target-missing-description:Sent when a service has backups enabled but its customer has no backup target.`,
    },
    'alert.triggered': {
      label: $localize`:@@webhookEvent-alert-triggered-label:Alert started`,
      description: $localize`:@@webhookEvent-alert-triggered-description:Sent when an alert of a service starts.`,
    },
    'alert.resolved': {
      label: $localize`:@@webhookEvent-alert-resolved-label:Alert ended`,
      description: $localize`:@@webhookEvent-alert-resolved-description:Sent when an alert of a service ends.`,
    },
    'oss.threshold_exceeded': {
      label: $localize`:@@webhookEvent-oss-threshold_exceeded-label:OSS threshold exceeded`,
      description: $localize`:@@webhookEvent-oss-threshold_exceeded-description:Sent when cross-border B2C sales in the EU exceed the OSS delivery threshold for the calendar year.`,
    },
    'payment.auto_exhausted': {
      label: $localize`:@@webhookEvent-payment-auto_exhausted-label:Automatic payment attempts exhausted`,
      description: $localize`:@@webhookEvent-payment-auto_exhausted-description:Sent when all automatic payment attempts for an invoice have failed and no further retry is scheduled.`,
    },
    'payment.auto_initiated': {
      label: $localize`:@@webhookEvent-payment-auto_initiated-label:Automatic payment started`,
      description: $localize`:@@webhookEvent-payment-auto_initiated-description:Sent when an automatic payment for an invoice is started with the customer's stored payment method.`,
    },
    'payment.auto_retry_scheduled': {
      label: $localize`:@@webhookEvent-payment-auto_retry_scheduled-label:Automatic payment retry scheduled`,
      description: $localize`:@@webhookEvent-payment-auto_retry_scheduled-description:Sent when an automatic payment for an invoice failed and another attempt was scheduled.`,
    },
    'payment.failed': {
      label: $localize`:@@webhookEvent-payment-failed-label:Payment failed`,
      description: $localize`:@@webhookEvent-payment-failed-description:Sent when a payment for an invoice fails at the payment provider.`,
    },
    'payment.initiated': {
      label: $localize`:@@webhookEvent-payment-initiated-label:Payment started`,
      description: $localize`:@@webhookEvent-payment-initiated-description:Sent when a payment for an invoice is started with the payment provider.`,
    },
    'payment.refunded': {
      label: $localize`:@@webhookEvent-payment-refunded-label:Payment refunded`,
      description: $localize`:@@webhookEvent-payment-refunded-description:Sent when a payment for an invoice is refunded.`,
    },
    'payment.succeeded': {
      label: $localize`:@@webhookEvent-payment-succeeded-label:Payment succeeded`,
      description: $localize`:@@webhookEvent-payment-succeeded-description:Sent when a payment for an invoice is confirmed by the payment provider.`,
    },
    'payment_method.attached': {
      label: $localize`:@@webhookEvent-payment_method-attached-label:Payment method added`,
      description: $localize`:@@webhookEvent-payment_method-attached-description:Sent when a payment method is stored as a customer's default for automatic payments.`,
    },
    'project.created': {
      label: $localize`:@@webhookEvent-project-created-label:Project created`,
      description: $localize`:@@webhookEvent-project-created-description:Sent when a project is created.`,
    },
    'project.deleted': {
      label: $localize`:@@webhookEvent-project-deleted-label:Project deleted`,
      description: $localize`:@@webhookEvent-project-deleted-description:Sent when a project is deleted.`,
    },
    'project.effort_billed': {
      label: $localize`:@@webhookEvent-project-effort_billed-label:Project effort billed`,
      description: $localize`:@@webhookEvent-project-effort_billed-description:Sent when the recorded effort of a project is billed to the customer.`,
    },
    'project.updated': {
      label: $localize`:@@webhookEvent-project-updated-label:Project updated`,
      description: $localize`:@@webhookEvent-project-updated-description:Sent when the details of a project are changed.`,
    },
    'promotion.created': {
      label: $localize`:@@webhookEvent-promotion-created-label:Promotion created`,
      description: $localize`:@@webhookEvent-promotion-created-description:Sent when a promotion is created.`,
    },
    'promotion.deactivated': {
      label: $localize`:@@webhookEvent-promotion-deactivated-label:Promotion deactivated`,
      description: $localize`:@@webhookEvent-promotion-deactivated-description:Sent when a promotion is deactivated and can no longer be redeemed.`,
    },
    'promotion.redemption.created': {
      label: $localize`:@@webhookEvent-promotion-redemption-created-label:Promotion redeemed`,
      description: $localize`:@@webhookEvent-promotion-redemption-created-description:Sent when a customer redeems a promotion.`,
    },
    'promotion.updated': {
      label: $localize`:@@webhookEvent-promotion-updated-label:Promotion updated`,
      description: $localize`:@@webhookEvent-promotion-updated-description:Sent when the settings of a promotion are changed.`,
    },
    'reference_document.deleted': {
      label: $localize`:@@webhookEvent-reference_document-deleted-label:Reference document deleted`,
      description: $localize`:@@webhookEvent-reference_document-deleted-description:Sent when a document backing a customer reference or a supplier invoice is deleted.`,
    },
    'reference_document.uploaded': {
      label: $localize`:@@webhookEvent-reference_document-uploaded-label:Reference document uploaded`,
      description: $localize`:@@webhookEvent-reference_document-uploaded-description:Sent when a document (e.g. a signed purchase order) is uploaded for a customer reference or a supplier invoice.`,
    },
    'script.created': {
      label: $localize`:@@webhookEvent-script-created-label:Script created`,
      description: $localize`:@@webhookEvent-script-created-description:Sent when a script is added to the catalog, including the integrated script of a newly loaded integrated stack.`,
    },
    'script.deleted': {
      label: $localize`:@@webhookEvent-script-deleted-label:Script deleted`,
      description: $localize`:@@webhookEvent-script-deleted-description:Sent when an admin script is deleted from the catalog.`,
    },
    'script.updated': {
      label: $localize`:@@webhookEvent-script-updated-label:Script updated`,
      description: $localize`:@@webhookEvent-script-updated-description:Sent when the settings of a script are changed.`,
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
    'shipment.delivered': {
      label: $localize`:@@webhookEvent-shipment-delivered-label:Shipment delivered`,
      description: $localize`:@@webhookEvent-shipment-delivered-description:Sent when an administrator marks a shipment as delivered.`,
    },
    'shipment.shipped': {
      label: $localize`:@@webhookEvent-shipment-shipped-label:Shipment shipped`,
      description: $localize`:@@webhookEvent-shipment-shipped-description:Sent when a shipment is handed to the delivery service, with carrier and tracking number.`,
    },
    'spool_job.canceled': {
      label: $localize`:@@webhookEvent-spool_job-canceled-label:Spooler job canceled`,
      description: $localize`:@@webhookEvent-spool_job-canceled-description:Sent when a spooler job for sending or printing a document is canceled.`,
    },
    'spool_job.completed': {
      label: $localize`:@@webhookEvent-spool_job-completed-label:Spooler job completed`,
      description: $localize`:@@webhookEvent-spool_job-completed-description:Sent when a spooler job has sent or printed its document.`,
    },
    'spool_job.failed': {
      label: $localize`:@@webhookEvent-spool_job-failed-label:Spooler job failed`,
      description: $localize`:@@webhookEvent-spool_job-failed-description:Sent when a spooler job for sending or printing a document finally fails.`,
    },
    'subscription.cancel_scheduled': {
      label: $localize`:@@webhookEvent-subscription-cancel_scheduled-label:Subscription cancellation scheduled`,
      description: $localize`:@@webhookEvent-subscription-cancel_scheduled-description:Sent when a subscription is set to be canceled at a later date.`,
    },
    'subscription.canceled': {
      label: $localize`:@@webhookEvent-subscription-canceled-label:Subscription canceled`,
      description: $localize`:@@webhookEvent-subscription-canceled-description:Sent when a subscription is canceled.`,
    },
    'subscription.config_change_failed': {
      label: $localize`:@@webhookEvent-subscription-config_change_failed-label:Subscription configuration change failed`,
      description: $localize`:@@webhookEvent-subscription-config_change_failed-description:Sent when a requested configuration change of a subscription could not be applied.`,
    },
    'subscription.config_change_requested': {
      label: $localize`:@@webhookEvent-subscription-config_change_requested-label:Subscription configuration change requested`,
      description: $localize`:@@webhookEvent-subscription-config_change_requested-description:Sent when a configuration change of a subscription is requested.`,
    },
    'subscription.config_changed': {
      label: $localize`:@@webhookEvent-subscription-config_changed-label:Subscription configuration changed`,
      description: $localize`:@@webhookEvent-subscription-config_changed-description:Sent when a configuration change of a subscription has been applied.`,
    },
    'subscription.confirmation_pending': {
      label: $localize`:@@webhookEvent-subscription-confirmation_pending-label:Subscription awaiting confirmation`,
      description: $localize`:@@webhookEvent-subscription-confirmation_pending-description:Sent when a plan order waits for an administrator to confirm it.`,
    },
    'subscription.confirmed': {
      label: $localize`:@@webhookEvent-subscription-confirmed-label:Subscription confirmed`,
      description: $localize`:@@webhookEvent-subscription-confirmed-description:Sent when an administrator confirms a plan order; the subscription starts.`,
    },
    'subscription.created': {
      label: $localize`:@@webhookEvent-subscription-created-label:Subscription created`,
      description: $localize`:@@webhookEvent-subscription-created-description:Sent when a subscription is created for a customer.`,
    },
    'subscription.period_charged': {
      label: $localize`:@@webhookEvent-subscription-period_charged-label:Subscription period charged`,
      description: $localize`:@@webhookEvent-subscription-period_charged-description:Sent when a billing period of a subscription, including its usage charges, is charged.`,
    },
    'subscription.price_changed': {
      label: $localize`:@@webhookEvent-subscription-price_changed-label:Subscription price changed`,
      description: $localize`:@@webhookEvent-subscription-price_changed-description:Sent when the price of a subscription changes, for example by a scheduled price adjustment.`,
    },
    'subscription.provision_failed': {
      label: $localize`:@@webhookEvent-subscription-provision_failed-label:Subscription provisioning failed`,
      description: $localize`:@@webhookEvent-subscription-provision_failed-description:Sent when the services of a subscription could not be provisioned.`,
    },
    'subscription.provisioned': {
      label: $localize`:@@webhookEvent-subscription-provisioned-label:Subscription provisioned`,
      description: $localize`:@@webhookEvent-subscription-provisioned-description:Sent when the services of a subscription have been provisioned.`,
    },
    'subscription.declined': {
      label: $localize`:@@webhookEvent-subscription-declined-label:Subscription declined`,
      description: $localize`:@@webhookEvent-subscription-declined-description:Sent when an administrator declines a plan order.`,
    },
    'subscription.resumed': {
      label: $localize`:@@webhookEvent-subscription-resumed-label:Subscription resumed`,
      description: $localize`:@@webhookEvent-subscription-resumed-description:Sent when a scheduled cancellation of a subscription is withdrawn and the subscription continues.`,
    },
    'subscription.service.removed': {
      label: $localize`:@@webhookEvent-subscription-service-removed-label:Subscription service removed`,
      description: $localize`:@@webhookEvent-subscription-service-removed-description:Sent when a provisioned service of a subscription is removed.`,
    },
    'subscription.service.renamed': {
      label: $localize`:@@webhookEvent-subscription-service-renamed-label:Subscription service renamed`,
      description: $localize`:@@webhookEvent-subscription-service-renamed-description:Sent when a provisioned service of a subscription is renamed.`,
    },
    'subscription.service.restarted': {
      label: $localize`:@@webhookEvent-subscription-service-restarted-label:Subscription service restarted`,
      description: $localize`:@@webhookEvent-subscription-service-restarted-description:Sent when a provisioned service of a subscription is restarted.`,
    },
    'subscription.service.started': {
      label: $localize`:@@webhookEvent-subscription-service-started-label:Subscription service started`,
      description: $localize`:@@webhookEvent-subscription-service-started-description:Sent when a provisioned service of a subscription is started.`,
    },
    'subscription.service.stopped': {
      label: $localize`:@@webhookEvent-subscription-service-stopped-label:Subscription service stopped`,
      description: $localize`:@@webhookEvent-subscription-service-stopped-description:Sent when a provisioned service of a subscription is stopped.`,
    },
    'subscription.service.suspended': {
      label: $localize`:@@webhookEvent-subscription-service-suspended-label:Subscription service suspended`,
      description: $localize`:@@webhookEvent-subscription-service-suspended-description:Sent when a service of a subscription is suspended, by an admin or because of overdue invoices.`,
    },
    'subscription.service.unsuspended': {
      label: $localize`:@@webhookEvent-subscription-service-unsuspended-label:Subscription service unsuspended`,
      description: $localize`:@@webhookEvent-subscription-service-unsuspended-description:Sent when the suspension of a subscription service is lifted.`,
    },
    'subscription.ssh_access_granted': {
      label: $localize`:@@webhookEvent-subscription-ssh_access_granted-label:SSH access granted`,
      description: $localize`:@@webhookEvent-subscription-ssh_access_granted-description:Sent when SSH access to a provisioned server of a subscription is granted.`,
    },
    'subscription.updated': {
      label: $localize`:@@webhookEvent-subscription-updated-label:Subscription updated`,
      description: $localize`:@@webhookEvent-subscription-updated-description:Sent when the details of a subscription are changed.`,
    },
    'system_update.completed': {
      label: $localize`:@@webhookEvent-system_update-completed-label:System update completed`,
      description: $localize`:@@webhookEvent-system_update-completed-description:A package update, installation or removal finished on a service.`,
    },
    'system_update.failed': {
      label: $localize`:@@webhookEvent-system_update-failed-label:System update failed`,
      description: $localize`:@@webhookEvent-system_update-failed-description:A package update, installation or removal failed on a service.`,
    },
    'supplier_creditor.allocated': {
      label: $localize`:@@webhookEvent-supplier_creditor-allocated-label:Supplier creditor account assigned`,
      description: $localize`:@@webhookEvent-supplier_creditor-allocated-description:Sent when a DATEV creditor account number is assigned to a supplier.`,
    },
    'supplier_invoice.created': {
      label: $localize`:@@webhookEvent-supplier_invoice-created-label:Supplier invoice created`,
      description: $localize`:@@webhookEvent-supplier_invoice-created-description:Sent when a supplier invoice is recorded.`,
    },
    'supplier_invoice.deleted': {
      label: $localize`:@@webhookEvent-supplier_invoice-deleted-label:Supplier invoice deleted`,
      description: $localize`:@@webhookEvent-supplier_invoice-deleted-description:Sent when a supplier invoice is deleted.`,
    },
    'supplier_invoice.document_uploaded': {
      label: $localize`:@@webhookEvent-supplier_invoice-document_uploaded-label:Supplier invoice document uploaded`,
      description: $localize`:@@webhookEvent-supplier_invoice-document_uploaded-description:Sent when the document of a supplier invoice is uploaded.`,
    },
    'supplier_invoice.issued': {
      label: $localize`:@@webhookEvent-supplier_invoice-issued-label:Supplier invoice booked`,
      description: $localize`:@@webhookEvent-supplier_invoice-issued-description:Sent when a supplier invoice is finalized and booked into the ledger.`,
    },
    'supplier_invoice.marked_paid': {
      label: $localize`:@@webhookEvent-supplier_invoice-marked_paid-label:Supplier invoice marked as paid`,
      description: $localize`:@@webhookEvent-supplier_invoice-marked_paid-description:Sent when a supplier invoice is marked as paid.`,
    },
    'supplier_invoice.marked_unpaid': {
      label: $localize`:@@webhookEvent-supplier_invoice-marked_unpaid-label:Supplier invoice marked as unpaid`,
      description: $localize`:@@webhookEvent-supplier_invoice-marked_unpaid-description:Sent when a supplier invoice that was marked as paid is marked as unpaid again.`,
    },
    'supplier_invoice.updated': {
      label: $localize`:@@webhookEvent-supplier_invoice-updated-label:Supplier invoice updated`,
      description: $localize`:@@webhookEvent-supplier_invoice-updated-description:Sent when the details of a supplier invoice are changed.`,
    },
    'supplier_invoice.voided': {
      label: $localize`:@@webhookEvent-supplier_invoice-voided-label:Supplier invoice voided`,
      description: $localize`:@@webhookEvent-supplier_invoice-voided-description:Sent when a booked supplier invoice is voided.`,
    },
    'supplier_profile.created': {
      label: $localize`:@@webhookEvent-supplier_profile-created-label:Supplier profile created`,
      description: $localize`:@@webhookEvent-supplier_profile-created-description:Sent when a supplier profile is created.`,
    },
    'supplier_profile.custom_data_added': {
      label: $localize`:@@webhookEvent-supplier_profile-custom_data_added-label:Supplier custom data added`,
      description: $localize`:@@webhookEvent-supplier_profile-custom_data_added-description:Sent when a custom data entry is added to a supplier profile.`,
    },
    'supplier_profile.custom_data_deleted': {
      label: $localize`:@@webhookEvent-supplier_profile-custom_data_deleted-label:Supplier custom data deleted`,
      description: $localize`:@@webhookEvent-supplier_profile-custom_data_deleted-description:Sent when a custom data entry is deleted from a supplier profile.`,
    },
    'supplier_profile.custom_data_updated': {
      label: $localize`:@@webhookEvent-supplier_profile-custom_data_updated-label:Supplier custom data updated`,
      description: $localize`:@@webhookEvent-supplier_profile-custom_data_updated-description:Sent when a custom data entry of a supplier profile is changed.`,
    },
    'supplier_profile.deleted': {
      label: $localize`:@@webhookEvent-supplier_profile-deleted-label:Supplier profile deleted`,
      description: $localize`:@@webhookEvent-supplier_profile-deleted-description:Sent when a supplier profile is deleted.`,
    },
    'supplier_profile.updated': {
      label: $localize`:@@webhookEvent-supplier_profile-updated-label:Supplier profile updated`,
      description: $localize`:@@webhookEvent-supplier_profile-updated-description:Sent when the details of a supplier profile are changed.`,
    },
    'time_entry.created': {
      label: $localize`:@@webhookEvent-time_entry-created-label:Time entry created`,
      description: $localize`:@@webhookEvent-time_entry-created-description:Sent when a time entry is recorded on a project.`,
    },
    'time_entry.deleted': {
      label: $localize`:@@webhookEvent-time_entry-deleted-label:Time entry deleted`,
      description: $localize`:@@webhookEvent-time_entry-deleted-description:Sent when a time entry of a project is deleted.`,
    },
    'time_entry.updated': {
      label: $localize`:@@webhookEvent-time_entry-updated-label:Time entry updated`,
      description: $localize`:@@webhookEvent-time_entry-updated-description:Sent when a time entry of a project is changed.`,
    },
    'usage.deleted': {
      label: $localize`:@@webhookEvent-usage-deleted-label:Usage record deleted`,
      description: $localize`:@@webhookEvent-usage-deleted-description:Sent when a usage record of a subscription is deleted.`,
    },
    'usage.recorded': {
      label: $localize`:@@webhookEvent-usage-recorded-label:Usage recorded`,
      description: $localize`:@@webhookEvent-usage-recorded-description:Sent when usage is recorded for a subscription, for example on a usage meter.`,
    },
    'usage.updated': {
      label: $localize`:@@webhookEvent-usage-updated-label:Usage record updated`,
      description: $localize`:@@webhookEvent-usage-updated-description:Sent when a usage record of a subscription is changed.`,
    },
    'vat_id.validation_failed': {
      label: $localize`:@@webhookEvent-vat_id-validation_failed-label:VAT ID validation failed`,
      description: $localize`:@@webhookEvent-vat_id-validation_failed-description:Sent when the VAT ID of a customer profile is found to be invalid.`,
    },
    'vat_id.validation_pending': {
      label: $localize`:@@webhookEvent-vat_id-validation_pending-label:VAT ID validation pending`,
      description: $localize`:@@webhookEvent-vat_id-validation_pending-description:Sent when the VAT ID of a customer profile is queued for validation.`,
    },
    'vat_id.validation_succeeded': {
      label: $localize`:@@webhookEvent-vat_id-validation_succeeded-label:VAT ID validated`,
      description: $localize`:@@webhookEvent-vat_id-validation_succeeded-description:Sent when the VAT ID of a customer profile is confirmed as valid.`,
    },
    'vat_id.validation_unavailable': {
      label: $localize`:@@webhookEvent-vat_id-validation_unavailable-label:VAT ID validation unavailable`,
      description: $localize`:@@webhookEvent-vat_id-validation_unavailable-description:Sent when the VAT ID of a customer profile cannot be validated because no validation service is available.`,
    },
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
    'warehouse.compartment.created': {
      label: $localize`:@@webhookEvent-warehouse-compartment-created-label:Compartment created`,
      description: $localize`:@@webhookEvent-warehouse-compartment-created-description:Sent when a compartment is created in a warehouse.`,
    },
    'warehouse.compartment.deleted': {
      label: $localize`:@@webhookEvent-warehouse-compartment-deleted-label:Compartment deleted`,
      description: $localize`:@@webhookEvent-warehouse-compartment-deleted-description:Sent when a compartment of a warehouse is deleted.`,
    },
    'warehouse.compartment.updated': {
      label: $localize`:@@webhookEvent-warehouse-compartment-updated-label:Compartment updated`,
      description: $localize`:@@webhookEvent-warehouse-compartment-updated-description:Sent when a compartment of a warehouse is changed.`,
    },
    'warehouse.created': {
      label: $localize`:@@webhookEvent-warehouse-created-label:Warehouse created`,
      description: $localize`:@@webhookEvent-warehouse-created-description:Sent when a warehouse is created.`,
    },
    'warehouse.deleted': {
      label: $localize`:@@webhookEvent-warehouse-deleted-label:Warehouse deleted`,
      description: $localize`:@@webhookEvent-warehouse-deleted-description:Sent when a warehouse is deleted.`,
    },
    'warehouse.updated': {
      label: $localize`:@@webhookEvent-warehouse-updated-label:Warehouse updated`,
      description: $localize`:@@webhookEvent-warehouse-updated-description:Sent when the details of a warehouse are changed.`,
    },
    'withdrawal_request.accepted': {
      label: $localize`:@@webhookEvent-withdrawal_request-accepted-label:Withdrawal request accepted`,
      description: $localize`:@@webhookEvent-withdrawal_request-accepted-description:Sent when a request to withdraw stock from a warehouse is accepted.`,
    },
    'withdrawal_request.cancelled': {
      label: $localize`:@@webhookEvent-withdrawal_request-cancelled-label:Withdrawal request cancelled`,
      description: $localize`:@@webhookEvent-withdrawal_request-cancelled-description:Sent when a pending request is cancelled because its subscription or order ended.`,
    },
    'withdrawal_request.created': {
      label: $localize`:@@webhookEvent-withdrawal_request-created-label:Withdrawal request created`,
      description: $localize`:@@webhookEvent-withdrawal_request-created-description:Sent when a request to withdraw stock from a warehouse is created, for example when an offer is accepted.`,
    },
    'withdrawal_request.rejected': {
      label: $localize`:@@webhookEvent-withdrawal_request-rejected-label:Withdrawal request rejected`,
      description: $localize`:@@webhookEvent-withdrawal_request-rejected-description:Sent when a request to withdraw stock from a warehouse is rejected.`,
    },
  };
}
