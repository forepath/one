# @decabill/documents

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

- Bytes, hashes and storage keys of documents must never change. `document-files.service.spec.ts` compares them with recorded values.
- Once a document is sent, its content PDF is never created again.
- The public routes for external signers only know the token of the link. They are limited and give no live updates.
- Steps that change the state of a document lock its row first.
