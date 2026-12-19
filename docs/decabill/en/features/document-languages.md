<!-- nav: Document languages -->

# Document languages

Decabill produces every recipient-facing PDF and email in the language of its recipient. Supported languages are **English (`en`)** and **German (`de`)**; more can be added by adding a message catalog. Every issued document is in exactly **one** language: an archived file never mixes languages. Only templates and building blocks of [Documents and e-signatures](./documents-and-signatures.md) hold several language variants.

## Language resolution

The language of an output is resolved in this order:

1. the **profile language** of the recipient (customer profile for customer outputs, employee profile for outputs addressed to an employee),
2. the **tenant default** `BILLING_DEFAULT_LANGUAGE` (setting under **Administration → Settings → Documents**: tenant value, then the value for all tenants, then the environment),
3. **English** (`en`).

Internal outputs without a recipient (inventory labels, internal inventory movement documents, vehicle logbooks and accident reports, collection case files for the agency, generated booking and journal texts) use the tenant default.

## Profile language

Customer and employee profiles have an optional **Language** field (`language`: `en`, `de`, or empty for the tenant default):

- Customers set it in their own profile; admins and managers in the customer administration.
- Admins set it on employee profiles.
- The console prefills it with the current console language when a profile is created.
- A change only affects documents produced afterwards; issued documents keep their language.
- `customer_profile.*` and `employee_profile.*` webhooks include `language`.

Account emails of the identity service (email confirmation, password reset, login codes) use the employee profile language of the account, else its customer profile language, else the tenant default.

## Frozen language

The resolved language is stored on every issued record: invoices, credit notes and void documents, offers and order confirmations, dunning notices, collection cases, inventory movements, postal letters and signable documents. Regenerations, derived credit notes and copies reuse the stored language, so a PDF downloaded again looks exactly like the original. Records issued before multi-language support were produced in English and are marked `en`.

| Output                                                        | Language                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Invoice, invoice email, e-invoice XML texts                   | Customer at issue (frozen)                                                |
| Credit note, void document                                    | The invoice's language                                                    |
| Offer, order confirmation, offer emails                       | Customer at archive (frozen)                                              |
| Dunning notice and email                                      | Customer when the notice is issued (frozen)                               |
| Collection case file                                          | Tenant default (addressed to the agency)                                  |
| Project effort report                                         | Billed: the invoice's language; otherwise the project customer's language |
| Inventory lending and return documents                        | Borrower (customer or employee profile), else the tenant default (frozen) |
| Putaway, transfer and withdrawal documents                    | Tenant default (internal, frozen)                                         |
| Postal cover page                                             | The letter's language (frozen)                                            |
| Other customer emails (subscriptions, payments, add-ons, ...) | Customer profile                                                          |
| Signable document, its protocol pages and emails              | Chosen per document (see below)                                           |

PDFs carry the language in `<html lang>` and in the PDF metadata; Factur-X titles and attachment descriptions are localized. Dates, numbers, amounts, distances and country names are formatted for the language. Column headers of exports (DATEV, CSV, GDPdU, SAF-T and similar) follow their format specifications and are not translated.

## Signable documents

A signable document has exactly one language, chosen when the draft is created: by default the profile language of the first customer or employee party, else the tenant default. It can be changed while the document is a draft. The content PDF, the protocol pages, the stamps and every document email (also to external signers) use this language. Sending is refused when a building block used in the document has no text in that language.

## Templates and building blocks

Templates and building blocks are the only multi-language artefacts:

- A version holds one variant per language with an identical structure (same fields, roles and blocks); publishing enforces this.
- A template declares its languages; publishing archives one specimen PDF and one definition JSON per language.
- The editor has a language switch to edit each variant.
- A document created from a template uses the variant of the document language.

## Tenant texts

Tenant texts printed on documents have per-language variants named `<KEY>_<LANG>`. A document uses the variant of its language, else the plain setting:

| Setting                               | Variants                                                                           |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `BILLING_DEFAULT_DELIVERY_TERMS_TEXT` | `BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN`, `BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE` |
| `DOCUMENT_SIGNING_CONSENT_TEXT`       | `DOCUMENT_SIGNING_CONSENT_TEXT_EN`, `DOCUMENT_SIGNING_CONSENT_TEXT_DE`             |

- **Dunning levels** have per-language name, intro and closing texts (`translations`); the plain fields are the default-language texts. Defaults are provided in English and German.
- **Tax notes** (reverse charge, exemption reasons and similar) are printed in the document language.
- **Document notes** and other free texts typed on a document are printed as typed.

## Related documentation

- **[Documents and e-signatures](./documents-and-signatures.md)**
- **[Customer profiles](./customer-profiles.md)** and **[Employee profiles](./employee-profiles.md)**
- **[Email notifications](./email-notifications.md)**
- **[Payment and delivery terms](./document-terms.md)**
- **[Dunning and collection](./dunning.md)**
- **[Environment configuration](../deployment/environment-configuration.md)**
