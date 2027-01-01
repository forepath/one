# decabill-frontend-ui-address-form

Fields of an address for all forms of Decabill: `decabill-address-form`.

```html
<decabill-address-form idPrefix="customer" required [countries]="countries" [(value)]="address" />
```

- `isAddressComplete(address)` says if street, postal code, city and country are filled in.
- A postal code that does not fit the country gets a hint with an example. It does not stop anybody from saving, because
  unusual codes exist. The known formats are in `postal-codes.constants.ts`.
- Name, company and VAT id differ from form to form, so they are not part of it.
