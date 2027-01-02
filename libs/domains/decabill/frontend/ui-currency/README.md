# decabill-frontend-ui-currency

Fields and notes about currencies that several pages of the console share.

```html
<decabill-currency-select inputId="invoiceCurrency" [(currency)]="currency" /> <decabill-fx-notice [unconverted]="statistics.unconverted" />
```

- `decabill-currency-select` finds the known currencies by code or name. Without `allowEmpty`, an empty value becomes
  EUR. `excludeCodes` leaves currencies out.
- `decabill-fx-notice` lists the amounts that a report left out because an exchange rate is missing. It shows nothing
  when the figures are complete.
- `largestUnconvertedPerCurrency` combines the missing amounts of several figures that can contain the same documents.
