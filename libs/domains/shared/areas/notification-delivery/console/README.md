# @forepath/notification-delivery-console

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

- The application gives the guards, the address of the routes and the names of its events to `createWebhooksRoutes`.
- The message center is in `libs/domains/shared/frontend/feature-notification-center`, because every page uses it.
