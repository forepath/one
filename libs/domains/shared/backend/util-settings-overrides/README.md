# util-settings-overrides

Database-backed overrides of environment-variable settings for the Agenstra controller and the Decabill billing manager.

- Each backend registers its catalog (`SettingDefinition[]`) and loads its override rows into the registry.
- `installSettingsOverridesEnv()` makes `process.env` reads of registered keys resolve **tenant override → global override → environment variable** (tenant taken from the async context, see `runWithTenantId`). The original environment is never mutated, so resetting an override lets the environment variable apply again.
- `resolveSettingValue(key, tenantId)` resolves for an explicit tenant.
- `normalizeSettingValue()` validates writes by type; `describeSettings()` builds the console view (secrets are never returned).

Settings read once at startup carry `restartRequired: true`. Only settings that are read per request / job inside the tenant context may use `scope: 'tenant'`.

## Settings of an area or contributor

`defineSettings` describes all settings in one place, `constants/<key>.settings.ts`. It is the only code that names an environment variable.

```ts
export const OFFER_SETTINGS = defineSettings('offers', {
  validDays: {
    env: 'BILLING_OFFER_VALID_DAYS',
    type: 'integer',
    default: 30,
    min: 1,
    category: 'offers',
    scope: 'tenant',
    description: 'How long an offer is valid.',
  },
});
```

The registration of the area gets `settings: OFFER_SETTINGS`. A service reads typed values, and every access follows the overrides and the current tenant:

```ts
constructor(@Inject(OFFER_SETTINGS.token) private readonly settings: SettingsOf<typeof OFFER_SETTINGS>) {}
```

- Without a `category`, only the environment counts and the console does not show the setting.
- Values that cannot be read, or are smaller than `min`, count as not set. Larger ones are cut to `max`.
- `parse` is for existing settings that are read differently. Their result has to stay as it is.
