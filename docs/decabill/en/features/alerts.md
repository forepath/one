<!-- nav: Alerts -->

# Alerts

First-party Decabill add-on module that watches a service and tells the customer when something is wrong: on everything the **Monitoring** charts and the **usage meters** show, and on conditions other add-ons report. Messages go to email, a signed webhook, Slack, Discord or Microsoft Teams. It works the same on every provider and installs nothing on the server.

Customers open **Alert channels** and **Alert presets** in the **Modules** tab of the dashboard; every service with the add-on shows an **Alerts** tab on the [service details](./service-details.md) page. Admins find the channels, the history and the presets of all customers in the **Extensions** area of the sidebar. Without the add-on on a service nothing is checked there.

The Alerts add-on is a **self-contained first-party contributor**:

- **Backend** (`libs/domains/decabill/contributors/alert-manager/backend`): a library of its own with controllers, services, entities, repositories, settings, jobs, emails and one root file (`alert-manager.contributor.ts`) that declares everything it adds.
- **Console** (`libs/domains/decabill/contributors/alert-manager/console`): a library of its own with the root file `alert-manager.contributor-ui.ts`, the service tab, the two pages, the lines in the charts of a service, its NgRx store, setting labels and notifications.

## Overview

| Aspect        | Detail                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Catalog key   | `alert-manager`                                                                                          |
| Module key    | `alert-manager`                                                                                          |
| Type          | `module` (first-party contributor), integrated add-on (always in the catalog, cannot be deleted)         |
| Service tab   | `id: alert-manager`, label `Alerts`, `order: 90`                                                         |
| Navigation    | Customer and admin: `alert-channels` (channels and the history of all services) and `alert-presets`      |
| Compatibility | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (the built-in provisioning set) |
| Activation    | Adds the predefined alerts, switched on and sent to the default channel                                  |
| Deactivation  | Ends active alerts; alerts, presets and history stay for a later activation                              |
| Pricing       | Registered with price `0`; configurable by the admin like any other add-on                               |

Alerts is an **integrated add-on** (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)). Admins attach it to plans like any other add-on.

## What can be watched

| Values                           | Source                                                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| CPU, memory, disk, load, network | The first source with values: the [node agent](./node-agent.md), values the add-on collects over SSH, the provider                                 |
| Every single Monitoring chart    | The provider, the node agent or an add-on, exactly as the chart shows it                                                                           |
| Usage meters                     | The value of the current billing period, or its share of the included usage                                                                        |
| Conditions of other add-ons      | Predefined alerts only, for example "Restart required" of [Updates](./update-manager.md) or a lost connection of [Interconnect](./interconnect.md) |

Services without a node agent get their server values over the same connection Decabill uses for provisioning: a short read-only script every five minutes. These values also appear as charts under Monitoring.

## Alerts

| Field               | Meaning                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------- |
| Severity            | Notice, Warning or Critical; decides the colour and the kind of the notification            |
| Value to watch      | One of the values above                                                                     |
| Evaluate as         | Average, highest, lowest or latest value within a time of 5 minutes to 7 days               |
| Alert when          | Above, at or above, below, at or below a threshold                                          |
| For at least        | How long the threshold has to be crossed before the alert starts (up to 24 hours)           |
| Ends at             | Optional distance to the threshold, so that an alert does not start and end again and again |
| Without values      | Keep the state (default) or alert                                                           |
| Send to             | The default channel (follows when the default changes), selected channels or nobody         |
| Remind while active | Never, or every 30 minutes to 24 hours                                                      |

Alerts come from three places:

- **Predefined**: brought along by the provider or an add-on. They cannot be changed or deleted, only switched on or off for each service. Every service starts with CPU above 90%, memory above 90%, disk above 85% and disk above 95%.
- **Preset**: from an alert preset, changed there.
- **Own**: created on this service.

Every alert can be **muted** for one hour up to 30 days. It is still checked and listed in the history, but sends nothing. When the mute ends while the alert is active, it is announced then.

Active thresholds are drawn as dashed lines in the charts of the Details tab. Usage meters that add up their days show no line, because the threshold applies to the whole billing period.

### How alerts are checked

Decabill checks every minute. Values that Decabill stores itself (node agent, collected values, add-ons) are read each time, provider values and usage meters about every five minutes, because provider APIs have request limits. Services that have waited longest come first, and customers take turns, so nobody holds up the others. A source that does not answer is asked less and less often, at most an hour apart. Requests to a customer's [own cloud account](./customer-cloud-accounts.md) do not count towards the shared limit. While a service is **suspended**, its alerts are paused.

Only a return to normal is reported as the end of an alert. When an alert ends for another reason, for example because it was switched off or deleted, the history names the reason and no message is sent.

Active alerts also appear among **Today's tasks** on the dashboard of the customer until they end. Muted alerts and alerts on a condition another add-on reports are left out there.

## Channels

Channels belong to a customer and serve all of their services. Alert messages use only these channels, not the [notification routing](./notifications.md) of the profile.

| Type            | Address                        | Notes                                                                                                      |
| --------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Login email     | The login email of the account | Always there and the default at first; follows a changed login email. Can be switched off, but not deleted |
| Email           | Any address                    | Used once the code sent to it (valid for 15 minutes) was entered                                           |
| Webhook         | HTTPS address                  | Signed JSON request, see below                                                                             |
| Slack           | Address of an incoming webhook |                                                                                                            |
| Discord         | Address of a channel webhook   | Names in a message never notify anyone (`@everyone`)                                                       |
| Microsoft Teams | Address of a workflow webhook  | Sent as an adaptive card                                                                                   |

- Webhook addresses and signing secrets are stored encrypted and never shown again; the list shows a shortened address.
- Addresses that lead into a private network are refused, both when they are saved and when a message is sent. Redirects are not followed.
- **Send test message** shows its result in the status of the channel. The history lists why a message was not delivered.
- A channel gets at most 60 messages an hour and a customer at most 200 over all channels (settings). Further ones are left out and listed as not sent.
- Receivers have five seconds to answer. Alert messages are tried three times, test messages once.
- When three messages in a row get no answer or a server error (5xx), the channel is **paused** for an hour, and the list shows until when. A test message that arrives ends the pause. A new address does so too (up to five times an hour), but the channel pauses again if its first message fails.
- Codes are limited to one every 30 seconds, three an hour and ten a day for each address, and 20 a day for each customer. The limits of an address do not apply to the customer's own login email.

### Webhook requests

```json
{
  "type": "alert.triggered",
  "createdAt": "2026-12-31T10:15:00.000Z",
  "alert": {
    "id": "0f6d…",
    "name": "High CPU usage",
    "severity": "warning",
    "value": 97.2,
    "threshold": 90,
    "unit": "percent",
    "startedAt": "2026-12-31T10:15:00.000Z",
    "resolvedAt": null
  },
  "service": { "subscriptionId": "…", "itemId": "…", "name": "web-1" }
}
```

`type` is `alert.triggered`, `alert.reminder`, `alert.resolved` or `alert.test` (`alert` and `service` are `null` in a test). The header `Forepath-Signature` is built with the signing secret of the channel in the same way as for [webhooks](./webhooks.md). The secret is shown once, when the channel is created or gets a new one.

## Presets

A preset is a set of alerts for several services. It can be assigned on the page **Alert presets** or in the tab of a service.

- Services stay **linked** to the preset: a change is applied to all of them at once.
- Services on which alerts of the preset were switched on or off by hand show **Update available** instead. The change is applied after a confirmation, and the switches are kept.
- Nothing changes on **suspended** services. They show **Update available** afterwards, and keep the alerts of a deleted preset as own alerts.
- When a preset is deleted or removed from a service, its alerts can stay there as own alerts or be deleted.
- Admins can create presets for one customer or for **all customers**. Customers can use the latter, but not change them.

## Settings

| Setting                                     | Default | Meaning                                                         |
| ------------------------------------------- | ------- | --------------------------------------------------------------- |
| `BILLING_ALERTS_MAX_CHANNELS`               | `20`    | Channels per customer besides the login email                   |
| `BILLING_ALERTS_MAX_PRESETS`                | `20`    | Presets per customer                                            |
| `BILLING_ALERTS_MAX_RULES`                  | `50`    | Own alerts and alerts of presets per service                    |
| `BILLING_ALERTS_MESSAGES_PER_HOUR`          | `60`    | Messages per channel and hour                                   |
| `BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR` | `200`   | Messages per customer and hour, over all channels               |
| `BILLING_ALERTS_HISTORY_DAYS`               | `90`    | Ended alerts and messages older than this are deleted           |
| `BILLING_ALERTS_CONCURRENCY`                | `4`     | Services checked in parallel                                    |
| `BILLING_ALERTS_PROVIDER_CALLS`             | `30`    | Requests to providers within a minute; every period read counts |

## REST API

| Audience | Method | Path                                                                                                       | Scope          |
| -------- | ------ | ---------------------------------------------------------------------------------------------------------- | -------------- |
| Customer | GET    | `/subscriptions/{subscriptionId}/items/{itemId}/alert-manager` (alerts, presets and channels)              | `alerts:read`  |
| Customer | GET    | `…/alert-manager/datasets`, `…/alert-manager/thresholds`                                                   | `alerts:read`  |
| Customer | POST   | `…/alert-manager/rules`; PUT, DELETE `…/rules/{ruleId}`; PUT `…/rules/{ruleId}/enabled`, `…/{ruleId}/mute` | `alerts:write` |
| Customer | GET    | `/contributor/addon/alert-manager/services`, `…/incidents`, `…/channels`, `…/presets`, `…/presets/{id}`    | `alerts:read`  |
| Customer | POST   | `…/channels`; PUT, DELETE `…/channels/{id}`                                                                | `alerts:write` |
| Customer | POST   | `…/channels/{id}/default`, `…/code`, `…/confirm`, `…/secret`, `…/test`                                     | `alerts:write` |
| Customer | POST   | `…/presets`; PUT, DELETE `…/presets/{id}` (`keepRules`)                                                    | `alerts:write` |
| Customer | POST   | `…/presets/{id}/services`, `…/services/{itemId}/update`; DELETE `…/services/{itemId}` (`keepRules`)        | `alerts:write` |
| Admin    | all    | The same paths below `/admin/billing`; lists accept `userId`                                               | `alerts:admin` |

## Events

`alert.triggered` and `alert.resolved` are sent to the [webhooks](./webhooks.md) of the installation and to the notification center of the console. Payload: `alertId`, `subscriptionId`, `itemId`, `serviceName`, `ruleId`, `ruleName`, `ruleNameDe`, `noticeCode` (only alerts that follow a condition reported by an add-on), `severity`, `value`, `threshold`, `unit`, `startedAt`, and for `alert.resolved` also `resolvedAt` and `reason`.

## For module authors

Provider and add-on modules declare predefined alerts with `alertRules` in their module definition: a key, a name in English and German, a severity and either a threshold condition or a notice code (`{ type: 'notice', code }`). A notice rule starts with the matching `addon.notice` of the module and ends when the module reports the condition as resolved. The first message to email, Slack, Discord and Teams contains the `defaultMessage` of the notice as its reason. The rules appear on every service that uses the provider or the add-on together with Alerts.
