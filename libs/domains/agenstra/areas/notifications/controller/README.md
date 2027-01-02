# @agenstra/notifications-controller

Sends the events of the agent controller to webhooks, the notification center and the action center, and decides who gets a notice.

| Service                                          | Task                                                                             |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| `AgenstraEventsService`                          | `AGENSTRA_EVENTS`: send an event, or listen to all of them                       |
| `ProviderNoticesService`                         | `PROVIDER_NOTICES`: a function for each provider that sends and resolves notices |
| `InAppNoticesService`                            | Turns an event into a notice with the rule of the event                          |
| `InAppRecipientsService`                         | Finds the accounts that get a notice                                             |
| `InAppViewersService`                            | Says what a browser may listen to                                                |
| `IdentityEventsService`, `IdentityEmailsService` | Events and emails of the shared identity library                                 |

## Terms

See [`@agenstra/notifications-api`](../api/README.md).

| Term | Meaning                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------- |
| Room | Group of people that a notice is for: one account, everyone of a workspace, or the whole staff |

## Special rules

- This area has no rules and payloads of its own, except for providers. The application hands in the rules as
  `NOTICE_RULES`, and who is signed in as `CONSOLE_SESSIONS`.
- Recipients are found when a notice is sent. Locked accounts never get one.
- The workspace of a provider notice comes from the call, never from the provider.
- Sending never fails for the caller: a provider only leaves a warning in the log.
- Registering the area also provides what the shared identity library needs for its events and emails (`IDENTITY_BRIDGE`).
