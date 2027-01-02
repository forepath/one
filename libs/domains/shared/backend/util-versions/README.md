# shared-backend-util-versions

Two people edit the same entry. Without protection, the second one brings back the old values of the first one, and nobody notices. Here, every entry comes with a version, and it is only saved if that version is still the current one.

## Protect a route

```ts
// Next to the entity: the fields that a person can edit. Only these count.
export const CUSTOMER_VERSION = version(CustomerEntity, ['name', 'address', 'phone']);

// In the DTO of the answer, for single entries and in lists
version: CUSTOMER_VERSION.of(customer),

@Patch(':id')
@Protected(CUSTOMER_VERSION, {
  current: (customers: CustomersController, request) => customers.get(request.params.id, request),
})
```

- The sender puts the version into the header `X-Entry-Version`. Without it nothing is compared, so existing integrations keep working. The consoles always send it.
- If somebody else has changed the entry, nothing is saved. The answer is 409 with the code `ENTRY_CHANGED` and the entry as `current` returns it.
- `current` calls the method that reads the entry. So it also checks the access: somebody who may not see the entry gets the usual answer and no conflict.
- Use `id` if the parameter of the route has another name.
- What has no row with an id, such as a setting that nobody has changed yet, uses `@ProtectedValue` with `key`, `version` (see `versionOf`) and `current`.
- Bulk actions and live connections call `VersionCheckService.run` for each entry, and name those that were not saved.
- Describe the header in `openapi.yaml`, and say that the version comes from reading the entry. AI tools then send it as well.

## How it works

- The version is calculated from the fields, with a key. So no table changes, a job that stores a measured value causes no conflict, and nobody can guess a secret field.
- Comparing and saving are one step: the entry is locked in the database meanwhile, also against the other processes. All locks of a process share one connection.
- Jobs do not take part. They only write their own fields and never a whole entity that they loaded earlier.

## Nothing forgotten

A route that changes or deletes something, or an action on an existing entry, has to be protected or to say why not:

```ts
@Post(':id/comments')
@Unprotected('Only adds a comment')
```

Each backend names the routes from before in `unprotected-routes.txt`, and its access test finds new ones. After protecting a route, take it out of the file:

```bash
UPDATE_UNPROTECTED_ROUTES=true npx nx test decabill-backend-billing-manager --testPathPatterns=access-list --skip-nx-cache
```
