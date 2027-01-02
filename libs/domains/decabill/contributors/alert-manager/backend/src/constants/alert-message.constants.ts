import type { AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';

/** Words of the messages to channels. */
export const ALERT_MESSAGE_TEXTS = {
  en: {
    triggered: 'Alert',
    resolved: 'Resolved',
    reminder: 'Still active',
    test: 'Test message',
    testBody: 'This channel receives alert messages.',
    value: 'Value',
    threshold: 'Threshold',
    since: 'Since',
    until: 'Until',
    service: 'Service',
    reason: 'Reason',
  },
  de: {
    triggered: 'Alarm',
    resolved: 'Behoben',
    reminder: 'Weiterhin aktiv',
    test: 'Testnachricht',
    testBody: 'Dieser Kanal empfängt Alarmmeldungen.',
    value: 'Wert',
    threshold: 'Schwelle',
    since: 'Seit',
    until: 'Bis',
    service: 'Dienst',
    reason: 'Grund',
  },
} as const;
/** Colours of messages in chats. */
export const ALERT_MESSAGE_COLORS: Readonly<Record<AlertSeverity | 'resolved', number>> = {
  info: 0x0d6efd,
  warning: 0xffc107,
  danger: 0xdc3545,
  resolved: 0x198754,
};
