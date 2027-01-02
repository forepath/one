import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { NOTICES, type NoticesApi } from '@forepath/decabill/backend/util-contributor-host';
import {
  ActionCenterRegistry,
  ActionCenterService,
  PlatformEmailDeliveryActionSource,
  PlatformUpdatesActionSource,
  PlatformWebhooksActionSource,
  toActionCenterSilenceWebhookPayload,
  UpdatesQueryService,
} from '@forepath/shared/backend';
import { Inject, Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BillingCostCentersActionSource } from './billing-cost-centers.action-source';
import { BillingDeliveryActionSource } from './billing-delivery.action-source';
import { BillingDocumentsActionSource } from './billing-documents.action-source';
import { BillingDomainsActionSource } from './billing-domains.action-source';
import { BillingDunningActionSource } from './billing-dunning.action-source';
import { BillingOperationsActionSource } from './billing-operations.action-source';
import { BillingPartnersActionSource } from './billing-partners.action-source';
import { BillingServicesActionSource } from './billing-services.action-source';
import { BillingSetupActionSource } from './billing-setup.action-source';
import { BillingSignaturesActionSource } from './billing-signatures.action-source';
import { BillingVehiclesActionSource } from './billing-vehicles.action-source';

/**
 * Wires Decabill into the shared action center: registers the billing sources (plus the shared platform sources for
 * updates, webhooks and email delivery), turns every published billing event into a change signal (changes made by
 * queue workers reach connected consoles as fast as HTTP changes) and publishes changes of silences for everyone as webhook events.
 */
@Injectable()
export class BillingActionCenterRegistrar implements OnModuleInit, OnModuleDestroy {
  private readonly removeListeners: Array<() => void> = [];

  constructor(
    private readonly registry: ActionCenterRegistry,
    private readonly actionCenter: ActionCenterService,
    @Inject(NOTIFICATIONS_API) private readonly publisher: NotificationsApi,
    private readonly dataSource: DataSource,
    private readonly updatesQuery: UpdatesQueryService,
    private readonly documents: BillingDocumentsActionSource,
    private readonly partners: BillingPartnersActionSource,
    private readonly operations: BillingOperationsActionSource,
    private readonly setup: BillingSetupActionSource,
    private readonly delivery: BillingDeliveryActionSource,
    private readonly dunning: BillingDunningActionSource,
    @Optional() private readonly costCenters?: BillingCostCentersActionSource,
    @Optional() private readonly vehicles?: BillingVehiclesActionSource,
    @Optional() private readonly signatures?: BillingSignaturesActionSource,
    @Optional() private readonly services?: BillingServicesActionSource,
    @Optional() @Inject(NOTICES) private readonly sink?: NoticesApi,
    @Optional() private readonly domains?: BillingDomainsActionSource,
  ) {}

  onModuleInit(): void {
    // The product module may be instantiated twice per process (app + queue module): wire only once.
    if (!this.actionCenter.claimWiring('decabill.registrar')) {
      return;
    }

    this.registry.register(
      this.setup,
      this.documents,
      this.partners,
      this.operations,
      this.delivery,
      this.dunning,
      ...(this.costCenters ? [this.costCenters] : []),
      ...(this.vehicles ? [this.vehicles] : []),
      ...(this.signatures ? [this.signatures] : []),
      ...(this.services ? [this.services] : []),
      ...(this.domains ? [this.domains] : []),
      new PlatformUpdatesActionSource(() => this.updatesQuery.getStatusSummary()),
      new PlatformWebhooksActionSource(this.dataSource),
      // SMTP settings are tenant settings on the admin-only settings page.
      new PlatformEmailDeliveryActionSource(this.dataSource, 'admin'),
    );
    this.removeListeners.push(
      this.publisher.addListener((type, scopeKey) => {
        if (!type.startsWith('action_center.')) {
          this.actionCenter.signalChange(scopeKey);
        }
      }),
      // Module state changes without an event (Antivirus / Update Manager summaries) refresh the service to-dos.
      ...(this.sink ? [this.sink.onStateChange((scopeKey) => this.actionCenter.signalChange(scopeKey))] : []),
      // Silence changes become webhook events (`action_center.silence.*`) of the request tenant.
      // Only silences for everyone: personal silences stay private (the API hides them from other users, too).
      this.actionCenter.onSilenceChange((change) => {
        if (change.silence.audience !== 'everyone') {
          return;
        }

        this.publisher.publish(
          change.change === 'created' ? 'action_center.silence.created' : 'action_center.silence.removed',
          toActionCenterSilenceWebhookPayload(change),
        );
      }),
    );
  }

  onModuleDestroy(): void {
    this.removeListeners.splice(0).forEach((remove) => remove());
  }
}
