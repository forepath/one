# @agenstra/notifications-console

The words of the console for the notices that providers send.

| What                 | Where                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------- |
| `default`            | The registration: title, text and link of `provider.notice` in the notification centre |
| `providerEventTexts` | Name and description of the events of providers on the page for webhooks               |

## Terms

| Term            | Meaning                                                                     |
| --------------- | --------------------------------------------------------------------------- |
| Provider notice | Something a provider for servers or imports reports, with a text of its own |

## Special rules

- The words for all other events belong to the area the event comes from. Until those areas are libraries of their own,
  they lie in `lib/notifications/<area>` of the feature library.
- The name of a provider comes from `PROVIDER_LABELS` in `@agenstra/notifications-api`. Providers that are not listed
  show their key.
