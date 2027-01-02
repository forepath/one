import { emailTextPrefix, type EventEmail } from '@forepath/shared/backend/util-contributors';

import type { DomainEmailTexts } from '../types/domain-emails.types';

const EXPIRES_AT = { en: 'Expires on {expiresAt}', de: 'Läuft ab am {expiresAt}' } as const;

/** All emails about domains look the same, only their texts differ. */
export function createDomainEmail(template: string, texts: Record<'en' | 'de', DomainEmailTexts>): EventEmail {
  const prefix = emailTextPrefix(template);
  const messagesOf = (language: 'en' | 'de'): Record<string, string> =>
    Object.fromEntries(
      Object.entries({ ...texts[language], expiresAt: EXPIRES_AT[language] }).map(([key, value]) => [
        `${prefix}.${key}`,
        value,
      ]),
    );

  return {
    template,
    routing: 'service',
    html: `{{#> email-layout}}
<h1 class="email-title">{{t "${prefix}.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "${prefix}.body" domainName=domainName}}</p>
{{#if expiresAt}}
<p>{{t "${prefix}.expiresAt" expiresAt=expiresAt}}</p>
{{/if}}
<p>{{t "${prefix}.action"}}</p>
{{/email-layout}}
`,
    text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "${prefix}.body" domainName=domainName}}}

{{#if expiresAt}}
{{{t "${prefix}.expiresAt" expiresAt=expiresAt}}}

{{/if}}
{{{t "${prefix}.action"}}}
`,
    messages: { en: messagesOf('en'), de: messagesOf('de') },
  };
}
