# @decabill/platform

Tenants, the issuer of documents, the audit log, the language and look of documents, and the answer about capabilities.

## Terms

| Term        | Meaning                                                                                |
| ----------- | -------------------------------------------------------------------------------------- |
| Tenant      | One of the brands in `TENANTS`. Each has its own data                                  |
| Global view | Administrators of a tenant in `TENANTS_ALLOW_GLOBAL_VIEWS` see the data of all tenants |
| Issuer      | The company on invoices and other documents                                            |
| Audit log   | What people of the administration have changed                                         |
| Capability  | A function that is on or off and that the console shows or hides                       |

## Special rules

- `GET /admin/billing/capabilities` collects the answers of all areas. It fails when a key is missing.
- The settings page is the shared area `settings`. This area only brings the table of its overrides.
- The application sets up the sign-in, because the library for it is not for areas.
