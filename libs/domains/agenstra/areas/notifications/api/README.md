# @agenstra/notifications-api

How the areas of the agent controller send events (`AGENSTRA_EVENTS`), and the rules that turn an event into a notice in the console.

## Terms

| Term            | Meaning                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------- |
| Event           | Something that happened, with a name that webhooks subscribe to and a payload (`data`)        |
| Notice          | Message in the console that follows from an event                                             |
| Notice rule     | Says for one event how severe it is, which fields the text gets, and who receives the notice  |
| Resolve key     | Name of a problem. A notice stays open until another event ends the problem with the same key |
| Provider notice | Message from a cloud or import provider, sent as the event `provider.notice`                  |

## Special rules

- Names and payloads of events are public, because webhooks contain them. Fields are only added, never renamed or moved.
- The area that an event is about builds the payload and names the workspace: `events.publish('ticket.created', toTicketEvent(ticket))`. This area knows no records of others.
- An event without a rule only goes to webhooks. Every one of them is listed in the test `notification-rules.spec.ts` of the agent controller.
- The application fills `NOTICE_RULES` and `CONSOLE_SESSIONS`.
