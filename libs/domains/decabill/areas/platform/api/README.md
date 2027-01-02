# @decabill/platform-api

What every area of Decabill builds on: tenants, the issuer of documents, the audit log, the language and look of documents, and capabilities.

## Terms

| Term        | Meaning                                                                                |
| ----------- | -------------------------------------------------------------------------------------- |
| Tenant      | One of the brands in `TENANTS`. Each has its own data                                  |
| Global view | Administrators of a tenant in `TENANTS_ALLOW_GLOBAL_VIEWS` see the data of all tenants |
| Issuer      | The company on invoices and other documents                                            |
| Audit log   | What people of the administration have changed                                         |
| Capability  | A function that is on or off and that the console shows or hides                       |

## Special rules

- `PROFILE_LANGUAGES` is filled by the application: it finds the language that a customer has chosen.
- An area contributes `CAPABILITIES` for its own functions. Each key has exactly one area.
- `AUDIT_LOGS` adds the tenant of the request itself. Ids that have no column of their own belong into `context`.
- Contributors do not use this library. They use `AUDIT_LOG`, `TENANT_VIEWS` and `ISSUER` of the host.
