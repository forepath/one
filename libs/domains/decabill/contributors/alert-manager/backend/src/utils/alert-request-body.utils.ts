import { ALERT_MESSAGE_COLORS } from '../constants/alert-message.constants';
import type { AlertChannelKind } from '../types/alert-manager.types';
import type { AlertLanguage, AlertMessage } from '../types/alert-message.types';

import { alertMessageText } from './alert-message.utils';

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
  const color = ALERT_MESSAGE_COLORS[message.kind === 'resolved' ? 'resolved' : message.severity];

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
