# decabill-frontend-feature-tenant-switch

Chip and dialog that choose the tenant whose data an area shows.

- `decabill-area-tenant-switch` is for the header of an area. It gets the state of the area as `view`, and shows itself
  only to people who may look at several tenants.
- `decabill-tenant-switch` is the chip with the dialog alone. Pages with other choices than tenants, such as
  the shared files, pass their own options.

```html
<fpc-page-header>
  <decabill-area-tenant-switch fpcPageHeaderContext [view]="facade" />
</fpc-page-header>
```
