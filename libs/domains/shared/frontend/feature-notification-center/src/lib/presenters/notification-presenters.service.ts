import { Injectable, LOCALE_ID, inject } from '@angular/core';
import type { NotifyOptions, ServerNotificationEvent } from '@forepath/shared/frontend/data-access-notification-center';
import {
  fpcFormatDate,
  fpcFormatDateTime,
  fpcFormatMoney,
  fpcFormatNumber,
} from '@forepath/shared/frontend/ui-components';

import {
  NOTIFICATION_PRESENTERS,
  type NotificationFormat,
  type NotificationPresenter,
  type NotificationPresenterSet,
} from './notification-presenter.types';

/**
 * Renders server events with the contributed presenters. Events without a presenter (e.g. notices of external
 * modules) show their plain-text default message in the console language, or a neutral text with the event type.
 */
@Injectable()
export class NotificationPresentersService {
  private readonly locale = inject(LOCALE_ID);
  private readonly sets = inject(NOTIFICATION_PRESENTERS, { optional: true }) ?? [];
  private readonly types = new Map<string, NotificationPresenter>();
  private readonly sources = new Map<string, string>();

  readonly format: NotificationFormat = {
    locale: this.locale,
    money: (value, currency) => fpcFormatMoney(value, currency, this.locale),
    date: (value) => fpcFormatDate(value ?? null, this.locale),
    dateTime: (value) => fpcFormatDateTime(value ?? null, this.locale),
    number: (value) => fpcFormatNumber(value, this.locale),
  };

  constructor() {
    for (const set of this.sets) {
      this.register(set);
    }
  }

  /** Adds presenters (later registrations win); used by `provideRouteNotificationPresenters` of lazy features. */
  register(set: NotificationPresenterSet): void {
    for (const [type, presenter] of Object.entries(set.types)) {
      this.types.set(type, presenter);
    }

    for (const [source, label] of Object.entries(set.sources ?? {})) {
      this.sources.set(source, label);
    }
  }

  /** Display name of an event source (`app` / `platform` / module key). */
  sourceLabel(source: string): string {
    if (source === 'app' || source === 'platform') {
      return '';
    }

    return this.sources.get(source) ?? source;
  }

  /** Notification options of a server event; `null` when a presenter hides it. */
  render(event: ServerNotificationEvent): NotifyOptions | null {
    const presenter = this.types.get(event.type);

    if (presenter?.hidden?.(event)) {
      return null;
    }

    const severity = presenter?.severity?.(event) ?? event.severity;
    const base: NotifyOptions = {
      severity,
      message: '',
      type: event.type,
      source: event.source,
      // Important server events also reach the user while the tab is in the background.
      desktop: severity === 'danger' || severity === 'warning',
      dedupeKey: `event|${event.id}`,
    };

    if (presenter) {
      return {
        ...base,
        title: this.text(presenter.title, event),
        message: this.text(presenter.message, event),
        link: presenter.link?.(event) ?? null,
      };
    }

    return {
      ...base,
      title: this.sourceLabel(event.source) || null,
      message:
        this.defaultMessage(event) ??
        $localize`:@@featureNotificationCenter-fallbackMessage:New event: ${event.type}:type:`,
    };
  }

  private text(
    value: string | ((event: ServerNotificationEvent, format: NotificationFormat) => string),
    event: ServerNotificationEvent,
  ): string {
    return typeof value === 'function' ? value(event, this.format) : value;
  }

  private defaultMessage(event: ServerNotificationEvent): string | null {
    const messages = event.defaultMessage;

    if (!messages) {
      return null;
    }

    const preferred = this.locale.toLowerCase().startsWith('de') ? messages.de : messages.en;

    return (preferred || messages.en || messages.de || '').trim() || null;
  }
}
