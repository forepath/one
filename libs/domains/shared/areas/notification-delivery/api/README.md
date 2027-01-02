# @forepath/notification-delivery-api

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

- The product and other areas send through `EVENT_DELIVERY`, `EMAIL_DELIVERY` and `IN_APP_DELIVERY`.
- The names of events are part of the public API. Never rename one.
