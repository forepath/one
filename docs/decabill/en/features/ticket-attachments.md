<!-- nav: Ticket Attachments -->

# Project ticket attachments

Decabill project tickets support file attachments below the ticket description.

Attachments are stored through the shared file-storage abstraction in the `projectTicketAttachments` scope and registered in the existing `billing_stored_files` registry, including content hashes and signatures when signing is enabled. Files are visible in the admin File Explorer under `project/tickets/attachments/...`.

## Security

Attachment endpoints require project access in addition to PAT scopes:

- `attachments:read` for listing/downloading.
- `attachments:admin` for uploading/deleting (admin-only).

The API always resolves the project and ticket first; download access is never granted by storage key alone.

- Uploads are limited while streaming (one file, `DECABILL_TICKET_ATTACHMENT_MAX_BYTES`, default 25 MiB): larger files are rejected with `413` before they are buffered.
- Downloads are always sent as `Content-Disposition: attachment` with `X-Content-Type-Options: nosniff`. Only PDF, PNG, JPEG, GIF, WebP and plain text keep their stored content type; every other type (HTML, SVG, scripts) is served as `application/octet-stream`, so an uploaded file can never run in the console's origin.

## Comment authors

Ticket comments carry the author's email only for admins and managers (and the static API key) and for the author themself. Customers reading a staff reply get `authorIsStaff: true` without the email and the console shows **Support** instead. The project board broadcast (`ticketCommentCreated`) never contains a staff author's email.
