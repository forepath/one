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
- The price that somebody set by hand wins over the one that comes from EUR. Who charges money uses `CURRENCY_PRICING`,
  which fails without a rate, and never falls back to the amount in EUR.
- `CatalogPriceTargetType` names every kind of price. The values are stored, so they must not change.
- `EUR_LIMITS` never blocks a payment because of a missing rate: it then compares the amount as it is.
- The area needs `BUYER_PROFILES`, `BOOKS`, `CURRENCY_USAGE`, `CURRENCIES_IN_USE`, `PAYMENT_LIMITS` and `VAT_ID_JOBS`,
  which the application offers.
