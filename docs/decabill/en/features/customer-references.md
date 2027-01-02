<!-- nav: Customer References -->

# Customer references

Customers often have their own reference for an order: a purchase order number, a contract number, a project number or a buyer reference such as the German Leitweg-ID. Decabill keeps these **customer references** ("your reference") from the offer or the checkout through the order confirmation, the subscriptions, projects and article orders it creates, up to every invoice, credit note and dunning notice, and embeds them in the e-invoice. The documents a customer sends with an order (for example the signed purchase order) are archived next to the reference.

## Reference kinds

| Kind       | Field               | Printed as        | E-invoice (EN 16931)                                                                                  |
| ---------- | ------------------- | ----------------- | ----------------------------------------------------------------------------------------------------- |
| `order`    | `orderReference`    | Your reference    | BT-13 purchase order reference (`ram:BuyerOrderReferencedDocument` / `cac:OrderReference`)            |
| `order`    | `orderDate`         | Your order of     | Printed only (date of the customer's order, travels with the order reference)                         |
| `contract` | `contractReference` | Contract          | BT-12 contract reference (`ram:ContractReferencedDocument` / `cac:ContractDocumentReference`)         |
| `project`  | `projectReference`  | Project reference | BT-11 project reference (`ram:SpecifiedProcuringProject` / `cac:ProjectReference`, UBL invoices only) |
| `buyer`    | `buyerReference`    | Buyer reference   | BT-10 buyer reference; overrides the profile value (Leitweg-ID) for this document                     |

Values are single-line strings of at most 64 characters; surrounding whitespace and control characters are removed. Documents without references look exactly as before: BT-13 keeps carrying the subscription number (offers and order confirmations: the document number) and BT-10 the profile's buyer reference.

## Where references are set

| Where                                      | Who                           | API                                                                                                       |
| ------------------------------------------ | ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| Offer draft (e.g. the number of a request) | Admins and managers           | `customerReferences` and `customerReferenceRequired` on `POST` / `PUT /admin/billing/offers(/:id)`        |
| Offer acceptance                           | Customer                      | Optional body `{ customerReferences }` on `POST /offers/:id/accept`                                       |
| Offer acceptance recorded by an admin      | Admins and managers           | `customerReferences` on `POST /admin/billing/offers/:id/accept`                                           |
| Cart / checkout                            | Customer                      | `customerReferences` on `PUT /cart` (carried to the article order and every subscription of the checkout) |
| Direct orders                              | Customer                      | `customerReferences` on `POST /subscriptions` and `POST /article-orders`                                  |
| Subscription (future invoices)             | Customer, admins and managers | `PUT /subscriptions/:id/references`, `PUT /admin/billing/subscriptions/:subscriptionId/references`        |
| Project                                    | Admins and managers           | `customerReferences` on `POST /admin/billing/projects(/:id)`                                              |
| Manual invoice draft                       | Admins and managers           | `customerReferences` on `POST /admin/billing/invoices/manual` and `POST /admin/billing/invoices/:id`      |
| Customer profile                           | Customer, admins and managers | `standingOrderReference`, `orderReferenceRequired` on the profile routes                                  |

At offer acceptance the given references are merged over the offer's own references and the profile's standing order reference, then frozen onto the offer. Endpoints that edit a stored document (subscription, project, manual invoice draft, cart) replace the references as a whole.

## Inheritance

The most specific value wins, field by field:

1. The document's own references (offer, checkout, manual invoice input).
2. Its origin: an accepted offer passes its references to the subscriptions, projects, open positions and invoices it creates; a subscription passes them to its recurring and configuration-change invoices; a project to its invoices; an invoice to its credit notes, partial credits and dunning notices; a backorder to the subscription created once it is available.
3. The profile's **standing order reference** (for example a framework order), used as order reference when nothing else provides one.

Changing a subscription's references affects the invoices issued from then on; issued invoices keep theirs (correct them with a credit note and a new invoice).

### Separate invoices per reference

An invoice carries exactly one order, contract, project and buyer reference. Open positions are therefore billed per currency **and** reference set: one-off positions of an accepted offer keep the offer's references, recurring charges use their subscription's current references, and positions with different references end up on separate invoices. Positions without references keep being combined as before.

## Required order reference

- **Profile:** `orderReferenceRequired` makes offer acceptance, checkout and direct orders (`POST /subscriptions`, `POST /article-orders`) refuse orders without an order reference (400). A standing order reference satisfies the requirement.
- **Offer:** `customerReferenceRequired` requires an order reference to accept that offer (customer and admin acceptance).

## Reference registry

Every customer has a registry of references (`billing_customer_references`). Entries are unique per customer, kind and value (case-insensitive). They are created explicitly or implicitly whenever a document carries a new reference, so the console can suggest earlier references and the documents of a reference are archived once and reused (for example one framework purchase order for several offers). The registry never rewrites documents: they keep their own snapshot of the values. The value of an entry is fixed; its order date, validity and label can change. An entry used by an accepted offer, a subscription, a project, an article order or an issued invoice cannot be deleted.

| Route                                                                                                                                | Scope              |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| `GET /customer-references` (`kind`, `search`, `limit`, `offset`)                                                                     | `references:read`  |
| `GET /customer-references/:id`                                                                                                       | `references:read`  |
| `POST /customer-references`                                                                                                          | `references:write` |
| `PATCH /customer-references/:id`                                                                                                     | `references:write` |
| `DELETE /customer-references/:id`                                                                                                    | `references:write` |
| `POST /customer-references/:id/documents` (multipart `file`, `caption`)                                                              | `references:write` |
| `GET /customer-references/documents/:documentId/download`                                                                            | `references:read`  |
| `DELETE /customer-references/documents/:documentId`                                                                                  | `references:write` |
| `/admin/billing/customer-references` and its sub-routes (same routes; list with required `userId`, create with `userId` in the body) | `references:admin` |

Admin routes are open to admins and managers and scoped to the tenant; customers only reach their own references.

New, changed and deleted references appear by themselves, for the customer and for administrators. An uploaded or deleted document does not send such a notice. Every reference has a `version`. API clients send it in the header `X-Entry-Version` when they change or delete the reference, and get **409** with the saved reference if somebody else was faster. The console then shows both versions.

## Invoice email route

A registry entry can carry a `notificationRoute` (`{ "email": "...", "cc": [...] }`, up to 20 carbon copies; `null` clears it), set on create or via `PATCH` by the customer or an admin / manager (in the console: when adding a reference, or in its details dialog from the registry table). Invoices, credit notes, payment emails and dunning notices of documents that carry the reference go to this route instead of the profile routing; with several routed references the order reference wins, then contract, project and buyer. The route is looked up when the email is sent, so a corrected address also applies to documents issued earlier. Setting or changing a route sends the same security notice as the profile routing to the profile email. Audit log entries and webhooks only record whether a route is set. See [Email notifications](./email-notifications.md#recipients-and-custom-notification-routing).

## Reference documents

- Allowed types: PDF, PNG, JPEG and XML (with an XML declaration, e.g. UBL or openTRANS orders). The type is detected from the file content; the type sent by the client is ignored.
- At most `BILLING_REFERENCE_DOCUMENT_MAX_BYTES` (default 15 MiB) per file and 10 files per reference.
- File names are sanitized; files are stored in the signed file registry (scope `reference/documents`) and appear in the [file explorer](./file-explorer.md).
- Downloads are always attachments with `X-Content-Type-Options: nosniff` (XML as `application/octet-stream`).
- Once the reference is used by a final document (accepted offer, subscription, project, article order or issued invoice) its documents are archived and cannot be deleted.

## Output

- **PDFs:** offers, order confirmations, invoices, credit notes and partial credits print header cards "Your reference", "Your order of", "Contract", "Project reference" and "Buyer reference" (the profile's buyer reference when the document has no override).
- **E-invoice:** see the table above; CII and UBL alike.
- **API responses:** `customerReferences` (object or `null`) on offers (admin and customer), invoices, subscriptions, projects, carts and article orders; offers also return `customerReferenceRequired`.
- **Webhooks:** `customerReferences` in the payloads of offer, invoice, subscription, project and article order events, plus `customer_reference.created` / `updated` / `deleted` and `reference_document.uploaded` / `deleted` (see [Webhooks](./webhooks.md)).
- **Search:** offers, invoices and subscriptions are found by their order reference.
- **Bank reconciliation:** a customer purchase order reference quoted in the payment text suggests the matching open invoice (see [Accounting](./accounting.md)).
- **DATEV:** the reference is exported as `Beleginfo-Art 1` / `Beleginfo-Inhalt 1`.
- **Audit:** registrations, changes (old and new value) and uploads are written to the billing audit log.

## Supplier side

Supplier invoices carry **our** references: `ourOrderReference` (our purchase order, BT-13 of the supplier's invoice), `ourOrderDate` and `buyerReference` (BT-10, our reference at the supplier); supplier profiles carry `ourCustomerNumber`. See [Supplier invoices](./supplier-invoices.md).

## Related documentation

- [Customer offers](./offers.md)
- [Invoices](./invoices.md)
- [E-invoice formats](./e-invoice-formats.md)
- [Customer profiles](./customer-profiles.md)
- [Cart and checkout](./cart-and-checkout.md)
- [Webhooks](./webhooks.md)
