import type { AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';

import type { AlertChannelKind, AlertMessageKind } from '../constants/alert-manager.constants';

export type AlertLanguage = 'en' | 'de';
/** What an add-on says about its notice. */
export type AlertNoticeMessage = Partial<Record<AlertLanguage, string>>;

const MAX_NOTICE_LENGTH = 500;

/** Everything a message says. Names, numbers and ids only. */
export interface AlertMessage {
  kind: AlertMessageKind;
  incidentId: string | null;
  ruleName: string;
  /** German name of predefined rules. */
  ruleNameDe: string | null;
  severity: AlertSeverity;
  serviceName: string;
  subscriptionId: string | null;
  itemId: string | null;
  value: number | null;
  threshold: number | null;
  unit: string | null;
  startedAt: Date;
  resolvedAt: Date | null;
  message?: AlertNoticeMessage;
}

const TEXTS = {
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
const COLORS: Readonly<Record<AlertSeverity | 'resolved', number>> = {
  info: 0x0d6efd,
  warning: 0xffc107,
  danger: 0xdc3545,
  resolved: 0x198754,
};

export function formatAlertValue(value: number | null, unit: string | null, language: AlertLanguage): string | null {
  if (value === null || !Number.isFinite(value)) return null;

  const number = (n: number): string =>
    new Intl.NumberFormat(language, { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1 }).format(n);

  switch (unit) {
    case 'percent':
      return `${number(value)} %`;
    case 'bytes':

    case 'bytes_per_second': {
      const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
      let scaled = value;
      let index = 0;

      // Same steps as the Monitoring charts.
      while (Math.abs(scaled) >= 1024 && index < units.length - 1) {
        scaled /= 1024;
        index += 1;
      }

      return `${number(scaled)} ${units[index]}${unit === 'bytes_per_second' ? '/s' : ''}`;
    }

    case 'ops_per_second':
    case 'packets_per_second':
      return `${number(value)}/s`;
    case 'seconds':
      return `${number(value)} s`;
    case 'count':
    case 'load':
    case null:
      return new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value);
    default:
      // Unit label of a usage meter.
      return `${new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value)} ${unit}`;
  }
}

function formatTime(value: Date, language: AlertLanguage): string {
  return `${new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(value)} UTC`;
}

export interface AlertMessageText {
  title: string;
  facts: Array<{ label: string; value: string }>;
}

export function alertMessageText(message: AlertMessage, language: AlertLanguage): AlertMessageText {
  const t = TEXTS[language];

  if (message.kind === 'test') return { title: t.test, facts: [{ label: t.test, value: t.testBody }] };

  const value = formatAlertValue(message.value, message.unit, language);
  const reason = (message.message?.[language] ?? message.message?.en)?.slice(0, MAX_NOTICE_LENGTH);
  const threshold = formatAlertValue(message.threshold, message.unit, language);

  return {
    title: `${t[message.kind]}: ${(language === 'de' && message.ruleNameDe) || message.ruleName} (${message.serviceName})`,
    facts: [
      { label: t.service, value: message.serviceName },
      ...(reason ? [{ label: t.reason, value: reason }] : []),
      ...(value ? [{ label: t.value, value }] : []),
      ...(threshold ? [{ label: t.threshold, value: threshold }] : []),
      { label: t.since, value: formatTime(message.startedAt, language) },
      ...(message.resolvedAt ? [{ label: t.until, value: formatTime(message.resolvedAt, language) }] : []),
    ],
  };
}

/** Slack reads `<…>` as links and mentions (`<!channel>`). */
function slackEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Discord and Teams render Markdown: names are shown as written. */
function markdownEscape(value: string): string {
  return value.replace(/([\\*_~`|>[\]()#])/g, '\\$1');
}

/** JSON body of a channel of the given kind. */
export function alertRequestBody(
  kind: Exclude<AlertChannelKind, 'email' | 'login_email'>,
  message: AlertMessage,
  language: AlertLanguage,
): Record<string, unknown> {
  const { title, facts } = alertMessageText(message, language);
  const color = COLORS[message.kind === 'resolved' ? 'resolved' : message.severity];

  switch (kind) {
    case 'webhook':
      return {
        type: `alert.${message.kind}`,
        createdAt: new Date().toISOString(),
        alert:
          message.kind === 'test'
            ? null
            : {
                id: message.incidentId,
                name: message.ruleName,
                severity: message.severity,
                value: message.value,
                threshold: message.threshold,
                unit: message.unit,
                startedAt: message.startedAt.toISOString(),
                resolvedAt: message.resolvedAt?.toISOString() ?? null,
              },
        service:
          message.kind === 'test'
            ? null
            : { subscriptionId: message.subscriptionId, itemId: message.itemId, name: message.serviceName },
      };
    case 'slack':
      return {
        text: slackEscape(title),
        attachments: [
          {
            color: `#${color.toString(16).padStart(6, '0')}`,
            fields: facts.map((fact) => ({ title: fact.label, value: slackEscape(fact.value), short: true })),
          },
        ],
      };
    case 'discord':
      return {
        // Names never notify anyone (`@everyone`).
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: markdownEscape(title).slice(0, 256),
            color,
            fields: facts.map((fact) => ({
              name: fact.label,
              value: markdownEscape(fact.value).slice(0, 1024),
              inline: true,
            })),
          },
        ],
      };
    case 'teams':
      return {
        type: 'message',
        attachments: [
          {
            contentType: 'application/vnd.microsoft.card.adaptive',
            content: {
              $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
              type: 'AdaptiveCard',
              version: '1.4',
              body: [
                {
                  type: 'TextBlock',
                  size: 'Medium',
                  weight: 'Bolder',
                  wrap: true,
                  color: message.kind === 'resolved' ? 'Good' : message.severity === 'danger' ? 'Attention' : 'Warning',
                  text: markdownEscape(title),
                },
                {
                  type: 'FactSet',
                  facts: facts.map((fact) => ({ title: fact.label, value: markdownEscape(fact.value) })),
                },
              ],
            },
          },
        ],
      };
  }
}
