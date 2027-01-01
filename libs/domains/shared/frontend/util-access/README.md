# shared-frontend-util-access

`describePages(routes)` lists every page of a console with the guards that protect it. Each console library stores the result in `page-list.txt`, and a test compares it. So a page that loses its guard or changes its address is a changed line in the review.

After a change that is intended:

```bash
UPDATE_PAGE_LIST=true npx nx test decabill-frontend-feature-billing-console --testPathPatterns=page-list --skip-nx-cache
```

Guards only keep menus and pages tidy. Who may see something is decided by the API, see `libs/domains/shared/backend/util-access`.
