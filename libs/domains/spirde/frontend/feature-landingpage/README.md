# spirde-frontend-feature-landingpage

Pages of the Spirde website: home, cloud builder, features, applications, locations, providers, pricing, MSP guide, comparisons, about and legal.

Run the unit tests with `nx test spirde-frontend-feature-landingpage`.

## Providers

The `/providers` page lists what the platform supports (`src/lib/providers/provider-catalog.ts`). It is static, like the other provider lists of the website.

- **Server provider:** add it to `MAP_PROVIDERS`, `PROVIDER_EVIDENCE` and `CLOUD_PROVIDER_LEGAL`. Unit tests fail when one is missing.
- **DNS provider or backup protocol:** add it to `provider-catalog.ts` when the billing backend gets one. Nothing checks this automatically.

## License

This library is **source available**. You may read it, and start it on your own computer to prepare a contribution. See [LICENSE](./LICENSE).
