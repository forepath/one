import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';

import type {
  CreateWebhookEndpointDto,
  RevealedWebhookSigningSecret,
  RotateWebhookSigningSecretDto,
  UpdateWebhookEndpointDto,
  WebhookDeliveryResponseDto,
  WebhookEventTypeResponseDto,
} from '../../types/webhook-endpoint.types';

import {
  clearAdminWebhookCreatedSigningSecret,
  clearAdminWebhookRotatedSigningSecret,
  clearAdminWebhookTestResult,
  clearAdminWebhooksError,
  createAdminWebhook,
  deleteAdminWebhook,
  loadAdminWebhookEventTypes,
  rotateAdminWebhookSigningSecret,
  testAdminWebhook,
  updateAdminWebhook,
} from './admin-webhooks.actions';
import {
  selectAdminWebhookEventTypes,
  selectAdminWebhookEventTypesError,
  selectAdminWebhookEventTypesLoading,
  selectAdminWebhookLastCreatedSigningSecret,
  selectAdminWebhookLastRotatedSigningSecret,
  selectAdminWebhookLastTestDelivery,
  selectAdminWebhookRotateError,
  selectAdminWebhooksDeleting,
  selectAdminWebhooksError,
  selectAdminWebhooksRotating,
  selectAdminWebhooksSaving,
  selectAdminWebhooksTesting,
} from './admin-webhooks.selectors';

@Injectable({
  providedIn: 'root',
})
export class AdminWebhooksFacade {
  private readonly store = inject(Store);

  readonly error$: Observable<string | null> = this.store.select(selectAdminWebhooksError);
  readonly saving$: Observable<boolean> = this.store.select(selectAdminWebhooksSaving);
  readonly deleting$: Observable<boolean> = this.store.select(selectAdminWebhooksDeleting);
  readonly testing$: Observable<boolean> = this.store.select(selectAdminWebhooksTesting);
  readonly eventTypes$: Observable<WebhookEventTypeResponseDto[]> = this.store.select(selectAdminWebhookEventTypes);
  readonly eventTypesLoading$: Observable<boolean> = this.store.select(selectAdminWebhookEventTypesLoading);
  readonly eventTypesError$: Observable<string | null> = this.store.select(selectAdminWebhookEventTypesError);
  readonly lastCreatedSigningSecret$: Observable<string | null> = this.store.select(
    selectAdminWebhookLastCreatedSigningSecret,
  );
  readonly lastTestDelivery$: Observable<WebhookDeliveryResponseDto | null> = this.store.select(
    selectAdminWebhookLastTestDelivery,
  );
  readonly rotating$: Observable<boolean> = this.store.select(selectAdminWebhooksRotating);
  readonly rotateError$: Observable<string | null> = this.store.select(selectAdminWebhookRotateError);
  readonly lastRotatedSigningSecret$: Observable<RevealedWebhookSigningSecret | null> = this.store.select(
    selectAdminWebhookLastRotatedSigningSecret,
  );

  loadEventTypes(): void {
    this.store.dispatch(loadAdminWebhookEventTypes());
  }

  create(dto: CreateWebhookEndpointDto): void {
    this.store.dispatch(createAdminWebhook({ dto }));
  }

  update(id: string, dto: UpdateWebhookEndpointDto): void {
    this.store.dispatch(updateAdminWebhook({ id, dto }));
  }

  delete(id: string): void {
    this.store.dispatch(deleteAdminWebhook({ id }));
  }

  test(id: string): void {
    this.store.dispatch(testAdminWebhook({ id }));
  }

  /** `overlapHours`: how long the previous secret keeps signing (backend default 24 when omitted, `0` revokes it). */
  rotateSigningSecret(id: string, overlapHours?: number): void {
    const dto: RotateWebhookSigningSecretDto = overlapHours === undefined ? {} : { overlapHours };

    this.store.dispatch(rotateAdminWebhookSigningSecret({ id, dto }));
  }

  clearRotatedSigningSecret(): void {
    this.store.dispatch(clearAdminWebhookRotatedSigningSecret());
  }

  clearCreatedSigningSecret(): void {
    this.store.dispatch(clearAdminWebhookCreatedSigningSecret());
  }

  clearTestResult(): void {
    this.store.dispatch(clearAdminWebhookTestResult());
  }

  clearError(): void {
    this.store.dispatch(clearAdminWebhooksError());
  }
}
