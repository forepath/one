# @decabill/files

Register of stored files: who a file belongs to, whether it is still unchanged, and the file explorer for administrators.

## Terms

| Term         | Meaning                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------- |
| Stored file  | A file in the file storage with an entry in the register                                      |
| Document ID  | 7 characters that are printed on documents and identify the stored file. The long form has 40 |
| Signature    | HMAC of the register over the content of a file. It is not the signature of a person          |
| Scope        | Kind of file. It decides the folder in the storage and in the file explorer                   |
| Unified view | Files of all tenants together                                                                 |

## Special rules

- Areas store the file first and register it afterwards, in the same transaction if they have one.
- Without a key for signatures the start fails in production.
- The keys only come from the environment and are not on the settings page.
