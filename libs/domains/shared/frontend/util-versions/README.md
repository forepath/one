# shared-frontend-util-versions

The console side of `libs/domains/shared/backend/util-versions`.

1. Send the version of the loaded entry with every change: `http.patch(url, dto, withVersion(customer.version))`.
2. If the request fails, `readEntryConflict(error)` returns the entry as it is saved now, or `null` for other errors.
3. `findDifferences` compares the loaded entry, the input and the saved entry. Show the result in `fpc-conflict-dialog`. The form keeps its input.
4. "Apply my changes" puts `applyMyChanges(current, differences)` into the form, with the new version. Nothing is saved until the person saves again. "Discard my changes" shows the saved entry.

- With automatic saving, wait for the answer and use its version for the next request. Otherwise somebody collides with their own change.
- After a bulk action, name the entries that were not saved.
