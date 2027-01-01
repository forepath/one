# decabill-frontend-ui-line-items

Editor for the lines of invoices, offers and bills: `decabill-line-items` with description, quantity, price and VAT
rate.

```html
<decabill-line-items idPrefix="create" minLines="1" [lines]="lines" [taxOptions]="options" (removed)="remove($event)">
  <ng-template [decabillLineItemStart]="lines" let-line let-i="index">kind of the line, article</ng-template>
  <ng-template [decabillLineItemDetails]="lines" let-line let-i="index">cost center</ng-template>
  <ng-template [decabillLineItemEnd]="lines" let-line>totals</ng-template>
</decabill-line-items>
```

- The fields write into the lines they get. The page adds and removes lines, and gives a new list each time.
- `withUnit` adds a field for the unit. The option `custom` adds a field for the VAT rate.
- What only one area knows (articles, vehicles, accounting, totals) goes into a slot, not into this library.
