# shared-backend-util-contributors

Registers areas and contributors. Each has one root file that says everything it brings. This library is part of the
host API: contributors of other authors may use it under the additional permission in its license.

```ts
export default defineDecabillContributor({
  key: 'antivirus',
  family: 'addon',
  displayName: 'Antivirus',
  apiVersion: 1,
  settings: ANTIVIRUS_SETTINGS,
  scopes: ANTIVIRUS_SCOPES,
  events: ANTIVIRUS_EVENTS,
  entities: [AntivirusScanEntity],
  controllers: [AntivirusController],
  providers: [AntivirusService],
  jobs: [job('collect-status', { every: collectIntervalMs, run: AntivirusCollectJob })],
  contributes: [addon(AntivirusAddon)],
});
```

| Part                           | For                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `defineContributorApplication` | The application names its host API versions, families, accepted contribution types and rules for routes                      |
| `defineContributionType`       | A kind of thing that can be added, with its interface and its check                                                          |
| `accept`                       | What an application does with the contributions of a type. The same cloud provider becomes a plan here and a workspace there |
| `checkRegistrations`           | Checks everything and puts it in order, before anything starts. The result has all tables, migrations, settings and queues   |
| `RegistrationsModule.forRoot`  | One Nest module per registration. Hands the contributions to the application                                                 |
| `provideApi`                   | Offers an interface to others. Everything else stays private                                                                 |

## Events

An event is declared once. Webhooks, messages in the consoles and the email follow from that, and the code only sends
the event:

```ts
event('antivirus_threat.detected', {
  payload: AntivirusThreatPayload,
  scope: 'antivirus:read',
  webhook: true,
  notice: { audience: 'customer', severity: 'danger', params: ['itemId'], resolveKey: eventKey('antivirus_threat', 'itemId') },
  email: { template: 'antivirus-threat-detected', routing: 'service', html, text, messages: { en, de } },
});
```

- The payload is a class with the decorators of `class-validator`. Fields that it does not have are never sent.
- `resolveKey` names an open problem. The event that ends it has the same key in `resolves`.
- Templates and texts of emails are part of the code, so that they also work in packages. The texts start with
  `email.<template>.`, and the subject is the text `email.<template>.subject`.

## Mistakes

A mistake in the application itself stops the start. A package from outside with a mistake is left out, together with
everything that needs it, and the reason is in the log.
