# @decabill/output

Files and documents that jobs create and send: printouts, exports, emails and letters, with one list of all jobs.

## Terms

| Term              | Meaning                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Job               | One printout, export or sent document. It keeps its status, its error and its file        |
| Kind              | What a job does, such as `print.invoice_document`. Each kind belongs to a business area   |
| Document delivery | What an area offers so that its documents can be sent: read, claim, release, mark as sent |
| Claim             | A document counts as sent from the request on, so that nobody sends it twice              |
| Letter            | A document at a postal service, with the status that the service reports                  |
| Postal service    | Prints and posts letters. Comes from a contributor or an installed package                |

## Special rules

- People with the role of an administrator see all jobs. Tokens only see the kinds whose permission they have.
- If a job fails for good or is cancelled, the document is released and can be sent again.
- A letter that the postal service rejects also releases its document, but only if nobody has sent it another way since.
- Jobs that hang or got lost in the queue are queued again by the job `spooler`, every minute by default.
- Finished jobs and their files are deleted after the number of days in the settings.
