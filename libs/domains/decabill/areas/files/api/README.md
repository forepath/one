# @decabill/files-api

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

- `FILE_LOCATIONS` is filled by the application: it lists the files of areas whose older files have no entry in the register.
- The methods do not check who asks. They take the tenant or say in their comment that they work without one.
