# @decabill/documents-api

Documents that people sign electronically or on paper, with templates and building blocks, the page for signing, terms for orders and files that belong to other entries.

## Terms

| Term               | Meaning                                                                        |
| ------------------ | ------------------------------------------------------------------------------ |
| Building block     | Reusable text with published versions                                          |
| Template           | Blueprint of a document with roles and blocks, with published versions         |
| Party              | Employee, customer or external person who signs or receives a copy             |
| Content PDF        | The frozen document that everybody signs                                       |
| Final PDF          | The content PDF with signatures, protocol pages and seals                      |
| Terms              | Published templates or uploads that are attached to orders, plans and articles |
| Reference document | File that belongs to an entry of another area, such as a customer reference    |
| Entry version      | Protects against overwriting. Not the published version of a template or block |

## Special rules

- Areas add what a document can link to, with its variables, at `DOCUMENT_RECORDS`.
- Areas add who may own reference documents, and who may see them, at `REFERENCE_DOCUMENT_OWNERS`. Customer references are already there.
- `DOCUMENT_DELIVERY` is optional. Without it, completed documents are not sent by letter or printed.
