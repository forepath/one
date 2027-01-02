# @decabill/tax-currency

Decides which VAT applies to a customer, checks VAT ids, converts amounts with the exchange rates of a day, and
keeps the prices of items in other currencies.

## Terms

| Term                | Meaning                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------- |
| Treatment           | Whether and for which country VAT is charged, with the note and the code for the invoice |
| Issuer              | The company that writes the invoices, with its country                                   |
| Reverse charge      | The customer accounts for the VAT, so the invoice has none                               |
| OSS                 | One-stop shop of the EU for sales to consumers in other member states                    |
| OSS threshold       | Sales per year from which the VAT of the customer country applies                        |
| VIES                | Service of the EU that confirms VAT ids                                                  |
| Functional currency | Currency of the books of a tenant                                                        |
| ECB                 | European Central Bank, which publishes a rate per 1 EUR on every working day             |
| Explicit price      | Price of an item in another currency that somebody set by hand                           |
| Unconverted         | Amounts that a report leaves out because there is no rate                                |

## Special rules

- Rates apply to all tenants. Only a tenant that may see all tenants can change them, or the only tenant there is.
- A rate that someone set wins over the rate of the bank for the same day.
- Writing a price checks that its item belongs to the tenant. A new kind of item needs its query in
  `constants/catalog-price-targets.constants.ts`.
- The job fetches rates only when a tenant uses another currency than EUR, or keeps books.
- The names of the job and of some settings still say `accounting`, because installations have stored them.
- A VAT id that VIES cannot confirm at the moment stays pending and is checked again by a job of the application.
