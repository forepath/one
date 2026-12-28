<!-- nav: Subscription Config Change -->

# Subscription Config Change (Up-/Downgrade)

Customers can modify the **configuration of an active plan** without switching plans or products. Supported changes:

- In-place **server type** upgrade or downgrade (when the provider supports that direction)
- **Add** or **remove** addons on the live subscription

Location / region changes, operating system image changes and plan/product switches are out of scope (the image chosen at order time stays; see [Customer operating system selection](./customer-os-image-selection.md)).

## Eligibility

Only subscriptions with `status === active` may start a config change. Blocked:

- `pending_cancel`, `pending_withdrawal`, `pending_backorder`, `canceled`
- Another in-flight `pending_config_change`
- A [suspended](./service-details.md#suspension) service on the subscription (403 for customers)
- The tenant's dunning order block applies to the customer (`DUNNING_ORDER_BLOCK_THRESHOLD`, 403; see [Dunning and collection](./dunning.md#order-block-and-service-suspension))

The subscription moves to `pending_config_change` while the async worker applies the request, then returns to `active` (success or failure).

## Provider capabilities

Provisioning providers declare two fail-closed flags:

| Flag                          | Meaning                                  |
| ----------------------------- | ---------------------------------------- |
| `supportsServerTypeUpgrade`   | In-place resize to a more expensive type |
| `supportsServerTypeDowngrade` | In-place resize to a cheaper type        |

All built-in providers register both `true`, except Vultr and dataforest, whose servers can only be upgraded. The server types offered are those of the region of the service (`region` in the eligibility response). Dynamic plugins must opt in. Equal-price (“lateral”) server-type changes are **rejected** there is no lateral-change rule.

Server type changes use the provider resize APIs (never recreate/destroy the VM). Location is never accepted on this path.

## Addons

Mid-life add/remove uses the same catalog as order-time addons. See [Addons](./addons.md).

- Existing active addon **configuration cannot be edited** in this flow
- Removing an addon clears its `configSnapshot` (secrets nuked)
- Re-adding later creates a new row with fresh config
- Script add-on removals run optional `deprovisionScriptTemplate` over SSH; empty template = status-only
- Only addons compatible with the server's operating system image are offered: the eligibility response carries `currentOsImage` and `availableAddonIds` leaves out addons whose `compatibleOsImages` do not match it. Adding such an addon is rejected with `400` and code `CONFIG_CHANGE_ADDON_INVALID`. Subscriptions without a recorded image are not filtered.

### Child addons

[Child addons](./addons.md#child-addons) follow their parent:

- **Add:** mandatory children of every added addon (transitively) are added in the same change, parent before child, and are implicitly allowed even when the plan does not list them. Children that are already active are skipped. Optional children are not added automatically; request them in `addAddonIds` (the plan must allow them).
- **Remove:** removing an addon also removes its mandatory children (transitively) unless the plan (`mandatoryAddonIds`), the subscription's provisioning option or another addon that stays active still requires them.
- **Required addons:** removing an addon that is still required (plan-mandatory, mandatory child of the provisioning option or of an addon that stays active) is rejected with `400` and code `CONFIG_CHANGE_ADDON_REQUIRED`.

The eligibility response carries `provisioningChildAddons` (`{ addonId, mandatory }`), the child addons of the subscription's script or integrated stack, so the UI can lock the mandatory ones.

### Module dependencies and runtime guards

Code modules can declare [required modules and runtime guards](./addons.md#module-dependencies-and-runtime-guards). In a config change:

- **Add:** adding a module add-on also adds the required modules it declares (dependency child links, transitively), required modules first, implicitly allowed even when the plan does not list them. A required module that is already active on the service (also through another catalog add-on of the same module) is not added a second time.
- **Remove:** dependency links never cascade. Removing a dependent (e.g. Interconnect) keeps its required modules (e.g. Network Manager). Removing a required module while a module that depends on it stays active is rejected with `400` and code `CONFIG_CHANGE_ADDON_REQUIRED`, naming the dependent; remove both in the same change instead.
- **Module guards:** the module's `guards.canActivate` / `guards.canDeactivate` run on the state after the change (removals first, then additions), once when the request is accepted (`phase: 'config-change'`) and again in the worker right before the step is applied (`phase: 'execution'`). A refusal, an error or a guard slower than 5 seconds rejects the change with `400` and code `ADDON_GUARD_REFUSED`; `message` carries the module's message, and a module code that is a valid slug is returned as `guardCode`. A dependent whose required module is missing from the final state is refused with `ADDON_GUARD_REFUSED` as well.

The eligibility response carries `lockedAddons` (`[{ addonId, code, reason }]`): active module add-ons that cannot be removed on their own, because a module that stays active requires them (`CONFIG_CHANGE_ADDON_REQUIRED`) or their module guard refuses the removal (`ADDON_GUARD_REFUSED`). The list is empty for subscriptions that are not `active`. The console shows these add-ons locked with the reason.

## UI

The billing console **Upgrade or downgrade** modal (row action **Change plan**) mirrors the Order Plan wizard: conditional steps (server type, addons, summary) with a live pricing panel and billing disclaimer. Preview amounts are **advisory**; submit recalculates server-side.

## API

| Method | Path                                            | Scope                 | Purpose                                                                             |
| ------ | ----------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------- |
| GET    | `/subscriptions/{id}/config-change/eligibility` | `subscriptions:read`  | Capabilities, current type, active addons, provisioning child addons, locked addons |
| POST   | `/subscriptions/{id}/config-change/preview`     | `subscriptions:read`  | Advisory delta + disclaimer                                                         |
| POST   | `/subscriptions/{id}/config-change`             | `subscriptions:write` | Accept intent (sync marker + queue)                                                 |

Request body may include `serverType`, `addAddonIds`, `removeAddonIds`, and `addonConfigs` (new adds only). Validation failures return Nest `400` with `{ message, code }` (stable codes such as `CONFIG_CHANGE_NOT_ELIGIBLE`, `CONFIG_CHANGE_SERVER_TYPE_LATERAL_UNSUPPORTED`, `CONFIG_CHANGE_ADDON_REQUIRED`, `ADDON_GUARD_REFUSED`).

## Async processing

1. Sync API writes encrypted `requestedPayload`, sets subscription `pending_config_change`, emits `subscription.config_change_requested`
2. BullMQ coordinator (`CONFIG_CHANGE_SCHEDULER_INTERVAL`, default 30s) enqueues unit jobs
3. Worker: claim CAS → resize → remove addons → add addons → one-shot billing → complete
4. Each successful step commits operational snapshots immediately and records `appliedSteps`
5. One-shot billing runs **only** if every requested step succeeded
6. Failures mark the change `failed`, return subscription to `active`, emit `subscription.config_change_failed`, no infra rollback; no one-shot billing

Stuck `processing` rows are reclaimed once after `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` (default 15m); a second timeout fails the change. Failed rows are terminal, customers must **submit a new** request against current committed state.

## Billing

| Mode                                                                     | Behavior                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Running period **not invoiced** yet (always for plans billed afterwards) | The period is charged at the new price later. An open position corrects the used time by `-delta × used share` (`config_change_credit` or `config_change_charge`), including earlier periods that still wait for their invoice. End state equals `old×elapsed + new×remaining`.                                                                    |
| Running period already invoiced (plans billed in advance)                | Remaining share of the delta: charge OP, or partial credit note (`reason: config_change`) against the invoice that billed the period charge (including accumulated invoices stamped with another subscription via OP `invoice_ref_id`). PDF/eInvoice; DATEV on later export. Leftover **adjustment** open positions alone do not flip this branch. |
| Absolute gross &lt; €0.01                                                | `billingOutcome: none` (audit only)                                                                                                                                                                                                                                                                                                                |

Rounding and tax follow `TaxCalculationService` (half-up to 2 decimals; net → tax → gross). Active promotions carry over: the correction is reduced by the discount the period itself gets (percentages, free days, free periods), so a customer never pays or gets back money for a waived period. A promotion that covers only some of the corrected periods reduces only their share. The start of the billing period does not move with a change.

All amounts are in the **subscription currency** (preview `amounts.currency`, the disclaimer snapshot and the adjustment open positions; EUR for EUR subscriptions regardless of `BILLING_DEFAULT_CURRENCY`). Subscriptions in other currencies price the new server type at their frozen rate (see [Subscription currency](./subscriptions.md#subscription-currency)) and added addons on the same frozen basis (explicit addon price, else EUR price × the subscription's frozen rate, or the rate frozen on the change at submit when the basis has none; preview and provisioning use the identical rate); amounts round to the currency's minor units and the "worth billing" floor is one unit of its smallest coin.

Settlement is implemented via shared `SubscriptionConfigChangeBillingService.applySettlement` (also used by [automatic daily price recalculation](./automatic-price-recalculation.md) with `price_recalc_*` source refs and credit reason). Whether the period is invoiced is decided by its own charge (`findChargedUntil`, `hasBilledPeriodCharge`), not by “any open position”.

**Recurring billing authority:** After any step commits to item/addon snapshots, subsequent period charges use those committed prices **even if** the config-change row ends `failed`.

## Notifications

| Event                                  | When                          |
| -------------------------------------- | ----------------------------- |
| `subscription.config_change_requested` | Intent accepted               |
| `subscription.config_changed`          | Worker completed successfully |
| `subscription.config_change_failed`    | Worker failed                 |

Nested addon lifecycle events (`addon.activated`, `addon.deactivated`, `addon.*_failed`) and `invoice.partial_credit_issued` are reused. Payloads never include secrets, interpolated scripts, or decrypted config.

## Security

- PAT: reuse `subscriptions:read` / `subscriptions:write`
- Encrypted storage: `requestedPayload` and addon `configSnapshot` via AES-256-GCM JSON transformers
- Logs / webhooks / emails / DTOs: no config secrets, credentials, or decrypted payloads

## Operations

### Environment knobs

Tune on **scheduler** and **worker** (same env as the API). Full table: [Environment configuration](../deployment/environment-configuration.md).

| Variable                              | Default  | Purpose                                                                  |
| ------------------------------------- | -------- | ------------------------------------------------------------------------ |
| `CONFIG_CHANGE_SCHEDULER_INTERVAL`    | `30000`  | Coordinator poll interval (ms) for pending / stuck config-change rows    |
| `CONFIG_CHANGE_SCHEDULER_BATCH_SIZE`  | `100`    | Max pending + reclaim candidates claimed per coordinator tick            |
| `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` | `900000` | Stuck `processing` reclaim threshold (15m); second timeout fails the row |

Related addon SSH timeout (mid-life script provision/deprovision): `BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS` (default `120000`). See [Addons](./addons.md).

Job names: `subscription-config-change.coordinator` / `subscription-config-change.unit`, see [Background jobs](../deployment/background-jobs.md).

### Empty deprovision script = status-only

For `script` addons, leave `deprovisionScriptTemplate` empty (or unset) when mid-life removal should **not** run remote undo. The worker still marks the subscription addon `inactive` and clears `configSnapshot`. Modules always use `teardown` when present.

Operators who need real remote cleanup must set a reverse script (or module teardown) before offering mid-life remove in production.

### Dynamic providers and resize flags

The built-in providers set both resize flags (Vultr and dataforest only the upgrade flag). **Dynamic** billing provider metadata must set `supportsServerTypeUpgrade` and/or `supportsServerTypeDowngrade` explicitly when in-place resize is supported. Omitted flags are treated as `false` (fail closed). Without them, customers cannot change server type on that provider even if `changeServerType` exists in code. See [Dynamic provider plugins](./dynamic-provider-plugins.md).

### Operator expectations after failure

- Partial infra may already be committed (resize and/or some addons); one-shot billing did not run
- Recurring billing follows committed snapshots
- Failed change rows are terminal, customer must submit a **new** request
- Do not expect automatic infra rollback

## Related documentation

- [Subscriptions](./subscriptions.md) Base subscription model and lifecycle
- [Addons](./addons.md) Addon changes included in config updates
- [Webhooks](./webhooks.md) Config-change and price-change events
- [Email notifications](./email-notifications.md) Consolidated price-change emails
- [Advance billing and yearly interval](./advance-billing-and-yearly-interval.md) Prepaid settlement interactions
- [Dynamic provider plugins](./dynamic-provider-plugins.md) Provider-backed plan options
- [Environment configuration](../deployment/environment-configuration.md) Related billing environment variables
- [Operator runbook](../deployment/operator-runbook.md) Day-2 ops for billing jobs
