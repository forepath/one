# @decabill/output-api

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

- Areas add their kinds of jobs with `SPOOL_KINDS` and their documents with `DELIVERABLE_DOCUMENTS`. Each call takes one entry.
- The names of the kinds and their payloads are stored. Waiting jobs of older versions use them, so they stay as they are.
- An error from `permanentSpoolError` ends a job at once. Every other error is tried again.
- The methods do not check who asks. They take the tenant of the request or of the job.
