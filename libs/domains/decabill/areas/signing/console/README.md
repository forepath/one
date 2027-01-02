# @decabill/signing-console

Signs PDF documents with certificates of the tenant and checks signed documents, also for people without an account.

## Terms

| Term               | Meaning                                                             |
| ------------------ | ------------------------------------------------------------------- |
| Root               | Certificate authority of a tenant. It issues all other certificates |
| Platform seal      | Signature of the tenant on every document that it issues            |
| Signer             | A person with a key of their own, with or without an account        |
| Rotation           | A new key replaces the current one. Old signatures stay valid       |
| Detached signature | Signature that is stored beside the document instead of inside it   |

## Special rules

- `/verify` is open to everybody. The QR code on documents opens it with `?documentId=`.
- The application decides with `createSigningKeysRoutes` who may see the keys.
