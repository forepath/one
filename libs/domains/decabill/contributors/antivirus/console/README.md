# @decabill/antivirus-console

The service tab of the Antivirus add-on: status, scans, quarantine and schedule. The API is in [`@decabill/antivirus`](../backend/README.md), where its terms are explained.

## Terms

| Term      | Meaning                                                                  |
| --------- | ------------------------------------------------------------------------ |
| Section   | What the right side of the tab shows: status, one scan, files, schedule  |
| Selection | The open section. It lives in the state, so it survives a reload of data |

## Special rules

- While a setup or a scan runs, the status is loaded again every 15 seconds and an open scan every 10 seconds.
- What somebody types into the settings or the schedule stays in `antivirus-tab.store.ts` while another section is open. Only a newer status of the server replaces it.
- Every action on a file asks for confirmation. Sections do not open dialogs themselves, they ask the tab.
