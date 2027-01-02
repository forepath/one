# @decabill/output-console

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

- The list follows the jobs by itself. New jobs and changes appear about a second later.
- Pages that wait for one file ask for their job until it is finished. They use `AdminSpoolerService` of the billing console for now.
- The application decides with `createOutputRoutes` who may open the page.
