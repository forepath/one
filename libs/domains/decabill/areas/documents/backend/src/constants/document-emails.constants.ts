import { NotificationRoutingGroup } from '@decabill/notifications-api';
import type { EventEmail } from '@forepath/shared/backend/util-contributors';

import { DOCUMENT_EMAIL_MESSAGES } from '../i18n/document-emails.texts';

type Messages = EventEmail['messages'];

const COMMON = { routing: NotificationRoutingGroup.DOCUMENTS, messages: DOCUMENT_EMAIL_MESSAGES as Messages } as const;

export const DOCUMENT_SIGNATURE_REQUESTED_EMAIL: EventEmail = {
  ...COMMON,
  template: 'document-signature-requested',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "documents.email.signatureRequested.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{t "documents.email.signatureRequested.intro" senderName=senderName documentTitle=documentTitle
  documentNumber=documentNumber}}
</p>
{{#if message}}
<p>{{t "documents.email.common.message"}}</p>
<p class="muted">{{message}}</p>
{{/if}} {{#if expiresAtLabel}}
<p>{{t "documents.email.common.signBy" date=expiresAtLabel}}</p>
{{/if}}
<p><a href="{{signingUrl}}">{{t "documents.email.common.action"}}</a></p>
{{#if personalLink}}
<p class="muted">{{t "documents.email.common.linkHint"}}</p>
{{else}}
<p class="muted">{{t "documents.email.common.accountHint"}}</p>
{{/if}} {{/email-layout}}
`,
  text: `{{{t "documents.email.signatureRequested.title"}}}

{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "documents.email.signatureRequested.intro" senderName=senderName documentTitle=documentTitle documentNumber=documentNumber}}}
{{#if message}}

{{{t "documents.email.common.message"}}}
{{{message}}}
{{/if}}
{{#if expiresAtLabel}}

{{{t "documents.email.common.signBy" date=expiresAtLabel}}}
{{/if}}

{{{t "documents.email.common.action"}}}: {{{signingUrl}}}

{{#if personalLink}}{{{t "documents.email.common.linkHint"}}}{{else}}{{{t "documents.email.common.accountHint"}}}{{/if}}
`,
};

export const DOCUMENT_SIGNATURE_REMINDER_EMAIL: EventEmail = {
  ...COMMON,
  template: 'document-signature-reminder',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "documents.email.signatureReminder.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{t "documents.email.signatureReminder.intro" senderName=senderName documentTitle=documentTitle
  documentNumber=documentNumber}}
</p>
{{#if message}}
<p>{{t "documents.email.common.message"}}</p>
<p class="muted">{{message}}</p>
{{/if}} {{#if expiresAtLabel}}
<p>{{t "documents.email.common.signBy" date=expiresAtLabel}}</p>
{{/if}}
<p><a href="{{signingUrl}}">{{t "documents.email.common.action"}}</a></p>
{{#if personalLink}}
<p class="muted">{{t "documents.email.common.linkHint"}}</p>
{{else}}
<p class="muted">{{t "documents.email.common.accountHint"}}</p>
{{/if}} {{/email-layout}}
`,
  text: `{{{t "documents.email.signatureReminder.title"}}}

{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "documents.email.signatureReminder.intro" senderName=senderName documentTitle=documentTitle documentNumber=documentNumber}}}
{{#if message}}

{{{t "documents.email.common.message"}}}
{{{message}}}
{{/if}}
{{#if expiresAtLabel}}

{{{t "documents.email.common.signBy" date=expiresAtLabel}}}
{{/if}}

{{{t "documents.email.common.action"}}}: {{{signingUrl}}}

{{#if personalLink}}{{{t "documents.email.common.linkHint"}}}{{else}}{{{t "documents.email.common.accountHint"}}}{{/if}}
`,
};

export const DOCUMENT_SIGNING_CODE_EMAIL: EventEmail = {
  ...COMMON,
  // The code checks who signs, so it never follows the routes of a customer
  routing: 'address',
  template: 'document-signing-code',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "documents.email.signingCode.title"}}</h1>
<p>{{t "documents.email.signingCode.intro" documentTitle=documentTitle documentNumber=documentNumber}}</p>
<p><span class="code-box">{{code}}</span></p>
<p class="muted">{{t "documents.email.signingCode.hint" minutes=minutes}}</p>
{{/email-layout}}
`,
  text: `{{{t "documents.email.signingCode.title"}}}

{{{t "documents.email.signingCode.intro" documentTitle=documentTitle documentNumber=documentNumber}}}

{{code}}

{{{t "documents.email.signingCode.hint" minutes=minutes}}}
`,
};

export const DOCUMENT_COMPLETED_EMAIL: EventEmail = {
  ...COMMON,
  template: 'document-completed',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "documents.email.completed.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "documents.email.completed.intro" documentTitle=documentTitle documentNumber=documentNumber}}</p>
<p>{{t "documents.email.completed.attached"}}</p>
{{#if documentId}}
<p class="muted">{{t "documents.email.completed.verify" verifyUrl=verifyUrl documentId=documentId}}</p>
{{/if}} {{/email-layout}}
`,
  text: `{{{t "documents.email.completed.title"}}}

{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "documents.email.completed.intro" documentTitle=documentTitle documentNumber=documentNumber}}}

{{{t "documents.email.completed.attached"}}}
{{#if documentId}}

{{{t "documents.email.completed.verify" verifyUrl=verifyUrl documentId=documentId}}}
{{/if}}
`,
};

export const DOCUMENT_DECLINED_EMAIL: EventEmail = {
  ...COMMON,
  template: 'document-declined',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "documents.email.declined.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "documents.email.declined.intro" documentTitle=documentTitle documentNumber=documentNumber}}</p>
{{#if reason}}
<p>{{t "documents.email.common.reason"}} {{reason}}</p>
{{/if}} {{/email-layout}}
`,
  text: `{{{t "documents.email.declined.title"}}}

{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "documents.email.declined.intro" documentTitle=documentTitle documentNumber=documentNumber}}}
{{#if reason}}

{{{t "documents.email.common.reason"}}} {{{reason}}}
{{/if}}
`,
};

export const DOCUMENT_VOIDED_EMAIL: EventEmail = {
  ...COMMON,
  template: 'document-voided',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "documents.email.voided.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "documents.email.voided.intro" documentTitle=documentTitle documentNumber=documentNumber}}</p>
{{#if reason}}
<p>{{t "documents.email.common.reason"}} {{reason}}</p>
{{/if}} {{/email-layout}}
`,
  text: `{{{t "documents.email.voided.title"}}}

{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "documents.email.voided.intro" documentTitle=documentTitle documentNumber=documentNumber}}}
{{#if reason}}

{{{t "documents.email.common.reason"}}} {{{reason}}}
{{/if}}
`,
};

export const DOCUMENT_EXPIRED_EMAIL: EventEmail = {
  ...COMMON,
  template: 'document-expired',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "documents.email.expired.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>{{t "documents.email.expired.intro" documentTitle=documentTitle documentNumber=documentNumber}}</p>
{{#if reason}}
<p>{{t "documents.email.common.reason"}} {{reason}}</p>
{{/if}} {{/email-layout}}
`,
  text: `{{{t "documents.email.expired.title"}}}

{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{{t "documents.email.expired.intro" documentTitle=documentTitle documentNumber=documentNumber}}}
{{#if reason}}

{{{t "documents.email.common.reason"}}} {{{reason}}}
{{/if}}
`,
};
