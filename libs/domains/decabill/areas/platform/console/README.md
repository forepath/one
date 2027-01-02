# @decabill/platform-console

The frame around every page of the console: top bar, sidebar and the panels on the right.

## Terms

| Term  | Meaning                                                                             |
| ----- | ----------------------------------------------------------------------------------- |
| Mode  | The sidebar shows the pages of customers or the administration                      |
| Group | Pages of the administration behind one entry. A group with one page shows that page |
| Panel | Cart, tasks or notifications on the right. Only one is open at a time               |

## Special rules

- An area brings its pages with `navigationUi`. Within a group they are sorted by `position`, which leaves gaps of ten.
- The groups and their order are in `labels/navigation.labels.ts`.
- Components of other areas inside the frame come from the route data `frameParts`, so that they are loaded with it.
- `apps/decabill/frontend-billing-console/sidebar-list.txt` shows what each role sees. `UPDATE_SIDEBAR_LIST=true` writes it again.
