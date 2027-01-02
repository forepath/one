# @decabill/tax-currency-api

Decides which VAT applies to a customer, checks VAT ids, and converts amounts with the exchange rates of a day.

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
| Unconverted         | Amounts that a report leaves out because there is no rate                                |

## Special rules

- On the server, inject `EXCHANGE_RATES` as `ExchangeRatesApi<EntityManager>`. Methods that take a manager read in the
  transaction of the caller.
- A rate is the amount of a currency for 1 EUR. The latest rate of at most 14 days before the date counts.
- The area needs `BUYER_PROFILES`, `BOOKS`, `CURRENCY_USAGE` and `VAT_ID_JOBS`, which the application offers.
