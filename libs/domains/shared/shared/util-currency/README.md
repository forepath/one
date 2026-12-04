# shared-shared-util-currency

Dependency-free currency helpers shared by backends and frontends:

- `KNOWN_CURRENCIES` / `KNOWN_CURRENCY_CODES`: active ISO 4217 currencies with their minor units (no funds, precious
  metals, SDR or test codes). Only these can be chosen for new data; stored documents keep their code.
- `isKnownCurrency`, `normalizeCurrency` (trimmed upper-case, `EUR` for empty input: backwards compatibility),
  `currencyMinorUnits`.

Run tests with `npx nx test shared-shared-util-currency`.
