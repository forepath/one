<!-- nav: Quick Search -->

# Quick Search

One search field in the top bar of the console that jumps to pages, services and records, in the customer area and the administration.

## Using it

- Open it with the search field in the top bar, with **Ctrl + K** (**⌘ + K** on a Mac) or with **/** outside a text field. On narrow screens the field is a magnifier icon.
- Type at least one character for pages and two for records. Pages show at once, records follow a moment later.
- **↑** and **↓** choose a result, **Enter** opens it, **Ctrl + Enter** (**⌘ + Enter**) opens it in a new tab, **Esc** closes the search.
- Several words narrow the results: every word has to match.
- Users with access to the administration get one list for both areas. Each result says whether it belongs to the **Customer area** or the **Administration**, and opening it switches the console mode with it. Your own security settings, access tokens and authorized apps are the same in both areas; they are marked **Authentication** and keep the current mode.

## What it finds

**Pages**: every page of your navigation, including the ones in groups, in the account menu and of the modules you use, plus the pages below them (for example Accounting, Journal). Common other words work too, such as "2FA" for Security or "credit note" for Billing.

**Records**, at most five per kind and area and 40 in total:

| Area           | Records                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer area  | Your services (name, plan, subscription number, hostname, domain name, IP address), subscriptions, invoices, offers, documents, projects, tickets, milestones, orders of goods, shipments, open backorders, cloud accounts and DNS accounts                                                                                                                                                                                           |
| Administration | Services, subscriptions, customers, invoices, offers, documents, projects, tickets, milestones, orders of goods, shipments, open backorders, cloud accounts, DNS accounts, suppliers, supplier invoices, users, plans, providers, add-ons, scripts, meters, promotions, inventory articles, warehouses, vehicles, document templates, building blocks and, when enabled, DATEV exports; employee profiles only for the role **Admin** |
| Modules (both) | Domains, DNS zones, subdomains (customer area only), networks, swarms, installed applications, backup plans and targets, firewall presets, IDS / IPS presets, alert channels and alert presets                                                                                                                                                                                                                                        |

Records with a page of their own open there. The others open their list, filtered to the record. Drafts of invoices and offers have no number yet and are not found.

Results whose name or number is exactly your text come first, with their group.

Hostnames, domain names and IP addresses of a service are the ones its page shows. Addresses are found once the status of the service was read for the first time. Domains with special characters are found by their full name or by whole words from the start (`müller.de`), not by a part of a word.

## Access

- The server decides what is found, with the same rules as the lists: customers only find their own records, managers and admins those of the current tenant, and employee profiles stay with admins.
- An admin or manager finds their own services and invoices in the customer area, never those of other customers there.
- Every result is read from the database when you search. A record that was deleted or that you may not open is not shown, even if the search index still knows it.
- Records of a module are only found while the module's page is in your navigation. After an add-on is booked or cancelled, this can take up to 30 seconds.
- Customers see no email addresses or internal notes in results. Targets, channels and accounts are found by their name only, never by their address or credentials.
- Personal access tokens need `search:read`, and find a kind of record only with the scope of its list, for example `invoices:read` for your own invoices and `invoices:admin` for those of the tenant. Names of related records, such as the customer of an invoice, are left out without their scope.
- AI assistants connected through the [MCP server](./mcp-server.md) use the same search with the scopes of their token. Administrators can switch the area `search` off there. Areas they switched off, such as `invoices`, are left out of the results too.

## Operation

With [search indexes](./search-indexes.md) enabled, most records of the administration are looked up in OpenSearch; services and the records of modules always come from the database. Without them, or while OpenSearch does not answer, the database is searched. No setup is needed. The API route is `GET /quick-search?q=`, optionally with `area=customer` or `area=admin`, limited to 120 searches per minute.
