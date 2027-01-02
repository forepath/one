# @decabill/antivirus

Virus scans of customer servers with ClamAV: a service add-on with status, scans, quarantine and schedule. The pages are in [`@decabill/antivirus-console`](../console/README.md).

## Terms

| Term         | Meaning                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------ |
| Finding      | A file that a scan reported, with its signature and what happened to it since              |
| Quarantine   | Folder on the server where found files are kept so that nothing can run them               |
| Signatures   | The databases of known threats. ClamAV downloads them on the server                        |
| Scanner mode | `daemon`: signatures stay in memory. `on-demand`: every scan loads them, for small servers |
| Status       | What the server reported last. It is collected on a schedule and read from the database    |

## Special rules

- Everything happens over SSH on the customer's server. Paths and names from there are untrusted: scripts quote them, and answers are parsed strictly. Records that cannot be read safely are counted, not guessed.
- Files are only moved or deleted by the id of a finding or a quarantine entry, never by a path from the request.
- The collection job marks threats as solved with a resolve key per service, so an open notice disappears once the files are handled.
- The scripts are tested against a fake server in a temporary folder (`testing/antivirus-host.testing.ts`).
