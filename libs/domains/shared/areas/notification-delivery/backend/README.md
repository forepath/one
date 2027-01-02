# @forepath/notification-delivery

Brings the events of a product to webhooks, emails and the message center of its console.

## Terms

| Term         | Meaning                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------- |
| Event        | Something that has happened, such as `user.created`                                         |
| Scope        | Whose webhooks and messages these are: a tenant, or `instance` for products without tenants |
| Webhook      | Address of a customer system that receives chosen events                                    |
| Delivery     | One attempt to send an event to a webhook                                                   |
| Notice       | Message about an event in the console of a person                                           |
| State change | Message to open consoles that is not stored                                                 |

## Special rules

- The application says in `createNotificationDeliveryArea` what only it knows: tenants, administrators, recipients and the words of its emails.
- The migrations of the tables are still in `libs/domains/shared/backend/feature-notifications`.
- A secret is returned only once. After a change both secrets sign for the chosen hours.
- Only people with a session of the console receive notices, never access tokens.
