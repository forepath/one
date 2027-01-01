<!-- nav: Profile Trust Score -->

# Profile Trust Score

Admins can review a trust score for every customer, supplier and employee profile in Decabill. All three kinds use the same scale and traffic light, so a level means the same everywhere. The score is shown as a traffic light in the admin profile lists (column _Trust_) and in the header of the profile detail pages; the Overview tab of a detail page shows the factor breakdown in the trust score panel.

## Scope

- **Audience:** Admins and managers for customer and supplier profiles, admins only for employee profiles
- **Frontend routes:** `/administration/customer-profiles`, `/administration/supplier-profiles`, `/administration/employee-profiles` and their detail pages (`/administration/{customer|supplier|employee}-profiles/{profileId}/overview`)
- **REST API:** `/admin/billing/{customer|supplier|employee}-profiles/{id}/trust-score`
- **Data source:** Internal Decabill billing, profile, account, time tracking and fleet data only

Customer self-service routes do **not** expose trust score data. Customers see how their account stands on their [dashboard](./dashboard-and-server-control.md#account-standing), calculated with its own rules, but never the score, its level or its factors.

## How scoring works

Each profile starts at a base score and then gains or loses points from trust factors. Customers are judged by their billing behaviour (subscriptions, invoices, payment attempts, auto-billing readiness, dunning and collection, withdrawals, backorders), suppliers by the data they hold and the invoices booked for them, employees by their records (time tracking, fleet). Customers and employees are backed by an account, so the security state of that account adds the shared account factors.

| Threshold | Level  |
| --------- | ------ |
| `>= 120`  | Green  |
| `70-119`  | Yellow |
| `< 70`    | Red    |

| Constant     | Value    |
| ------------ | -------- |
| Base score   | `100`    |
| Score clamp  | `0-200`  |
| Snapshot TTL | `1 hour` |

A locked account caps the level at red while the lock lasts, whatever the score.

The source of truth for weights and caps is `trust-score.constants.ts` in the billing-manager feature library. Factor labels are localized in the console by factor id; the API also returns English `label` and `description` texts.

## Implemented factors

### Account factors (customers and employees)

Provider `account_security`. Applies while the profile's account exists.

| Factor id                    | Points | Rule                                                                                                                    |
| ---------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| `account_two_factor_enabled` | `+10`  | The account signs in with a second factor (authenticator app, email code or security key)                               |
| `account_email_confirmed`    | `+5`   | The account email address is confirmed                                                                                  |
| `account_email_unconfirmed`  | `-10`  | The email is still unconfirmed 7 days after registration (not applied to SSO accounts)                                  |
| `account_failed_sign_ins`    | `-15`  | Consecutive failed password or second-factor attempts reached the backoff threshold (`>= 5`)                            |
| `account_locked`             | `-50`  | The account is locked by an admin; the level stays red while the lock lasts (see [Authentication](./authentication.md)) |

### Customer factors

Provider `internal_billing`.

| Factor id                     | Points                  | Rule                                                                                                                            |
| ----------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `base_score`                  | `+100`                  | Neutral baseline for every profile                                                                                              |
| `profile_complete`            | `+10`                   | Billing profile passes Decabill completeness checks                                                                             |
| `active_or_past_subscription` | `+15`                   | Customer has at least one active or past subscription                                                                           |
| `multi_period_tenure`         | `+20`                   | Customer has at least two billed subscription invoices                                                                          |
| `on_time_payments`            | `+5` each, cap `5`      | Successful payment attempts completed on or before invoice due date                                                             |
| `auto_billing_ready`          | `+10`                   | Auto-billing enabled and reusable payment method on file                                                                        |
| `no_withdrawal`               | `+10`                   | Subscription history exists and no withdrawal is recorded                                                                       |
| `overdue_invoices`            | `-15` each, cap `5`     | Customer currently has open or overdue invoices                                                                                 |
| `dunning_level`               | `-5` per level, cap `3` | Highest dunning level of the customer's open (active or paused) dunning cases on overdue invoices (see [Dunning](./dunning.md)) |
| `collection_cases`            | `-30` each, cap `2`     | Invoices of the customer ever handed over to collection                                                                         |
| `failed_payments`             | `-10` each, cap `5`     | Failed payment attempts are recorded                                                                                            |
| `auto_payment_exhausted`      | `-20`                   | At least one invoice reached `auto_payment_status = exhausted`                                                                  |
| `product_withdrawal`          | `-25`                   | A subscription withdrawal was initiated or completed                                                                            |
| `backorder_failures`          | `-5` each, cap `3`      | Failed backorder attempts are recorded                                                                                          |
| `vat_id_invalid`              | `-25`                   | Business customer whose VAT ID failed validation (same rule as for suppliers)                                                   |

### Supplier factors

Provider `internal_supplier`. Suppliers have no account, so they are scored by their data and the supplier invoices booked for them.

| Factor id                        | Points              | Rule                                                                                      |
| -------------------------------- | ------------------- | ----------------------------------------------------------------------------------------- |
| `supplier_profile_complete`      | `+10`               | The profile contains the data required for booking and paying its invoices                |
| `supplier_vat_id_validated`      | `+10`               | The supplier VAT ID passed validation                                                     |
| `supplier_contract_on_file`      | `+10`               | At least one supplier contract is recorded                                                |
| `supplier_tenure`                | `+20`               | Supplier invoices were booked in at least two distinct months                             |
| `supplier_documented_invoices`   | `+5` each, cap `5`  | Booked invoices with the supplier's original document uploaded                            |
| `supplier_vat_id_invalid`        | `-25`               | The supplier VAT ID failed validation                                                     |
| `supplier_identity_mismatch`     | `-15` each, cap `2` | Booked invoices whose VAT ID or country differs from the profile (a classic fraud signal) |
| `supplier_voided_invoices`       | `-10` each, cap `3` | Supplier invoices that had to be voided                                                   |
| `supplier_undocumented_invoices` | `-5` each, cap `5`  | Booked invoices without the original document                                             |

### Employee factors

Provider `internal_employee`, in addition to the account factors.

| Factor id                        | Points              | Rule                                                                                                            |
| -------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `employee_profile_complete`      | `+10`               | Name, address and email of the employee are on file                                                             |
| `employee_hourly_rate_set`       | `+5`                | An internal hourly cost rate is set (see [Employee profiles](./employee-profiles.md#internal-hourly-cost-rate)) |
| `employee_regular_time_tracking` | `+15`               | Time was recorded in at least 2 of the last 3 calendar months                                                   |
| `employee_licence_valid`         | `+10`               | The latest driving licence check is valid and not overdue, and the licence has not expired                      |
| `employee_licence_issue`         | `-20`               | The latest licence check failed, is overdue or the licence has expired                                          |
| `employee_accidents`             | `-10` each, cap `3` | Accidents as driver with own or shared fault in the last 12 months (see [Vehicles](./vehicles.md))              |
| `employee_incomplete_trips`      | `-5` each, cap `3`  | Logbook trips that still miss mandatory details                                                                 |

## Persistence model

Decabill stores a denormalized trust snapshot on `billing_customer_profiles`, `billing_supplier_profiles` and `billing_employee_profiles`:

- `trust_score`
- `trust_level`
- `trust_score_updated_at`

The admin lists use that snapshot so profile pagination stays cheap; lists and detail pages refresh snapshots that are older than the TTL. The score detail endpoint (`GET …/trust-score`) returns the full factor breakdown and recomputes it only when the stored snapshot is stale (older than 1 hour); `POST …/trust-score/recompute` always recomputes and refreshes the snapshot.

## Recompute triggers

Customer scores are refreshed automatically after these billing mutations:

- invoice issue, manual paid/unpaid changes, and invoice voiding
- payment success and payment failure
- subscription create, cancel, resume, and withdrawal start
- auto-billing enable or disable
- payment method attachment

Supplier, employee and account-related scores are refreshed by events, coalesced per profile within 2 seconds:

| Event                                                                        | Refreshes                                    |
| ---------------------------------------------------------------------------- | -------------------------------------------- |
| `supplier_invoice.*`, `supplier_profile.updated`                             | The supplier                                 |
| `user.updated` (lock, unlock, second-factor resets, sessions ended, role, …) | Customer and employee profile of the account |
| `vat_id.validation_succeeded`, `vat_id.validation_failed`                    | Customer and employee profile of the account |
| `time_entry.created`, `time_entry.updated`, `time_entry.deleted`             | The employee (else the recording account)    |
| `vehicle.trip.*`, `vehicle.accident.*`, `vehicle.licence_check.*`            | The driver's profiles                        |

Admins can also force a recompute with **Recompute** in the trust score panel of a detail page or through the recompute endpoints.

## Admin API

| Method | Path                                                        | Purpose                                                                                    |
| ------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET`  | `/admin/billing/{kind}-profiles`                            | Returns `trustScore`, `trustLevel`, and `trustScoreUpdatedAt` in list items                |
| `GET`  | `/admin/billing/{kind}-profiles/{id}`                       | Returns the stored trust snapshot on the admin profile detail                              |
| `GET`  | `/admin/billing/{kind}-profiles/{id}/overview`              | Detail page context, including the trust snapshot (`trust`: `score`, `level`, `updatedAt`) |
| `GET`  | `/admin/billing/{kind}-profiles/{id}/trust-score`           | Returns score, level, and factor breakdown (recomputed when the snapshot is stale)         |
| `POST` | `/admin/billing/{kind}-profiles/{id}/trust-score/recompute` | Forces recompute and returns refreshed detail                                              |

`{kind}` is `customer`, `supplier` or `employee`. The routes use the role and PAT scope of their controller: `customer_profile:admin`, `supplier_profile:admin`, `employee_profile:admin` (employee profiles: admin role only). No new PAT scopes were added.

## Webhooks

Decabill publishes an admin-facing webhook event when the traffic-light level of a profile changes:

| Event                          | Payload fields                                                   |
| ------------------------------ | ---------------------------------------------------------------- |
| `customer_trust.level_changed` | `userId`, `profileId`, `previousLevel`, `level`, `score`         |
| `supplier_trust.level_changed` | `profileId`, `supplierNumber`, `previousLevel`, `level`, `score` |
| `employee_trust.level_changed` | `userId`, `profileId`, `previousLevel`, `level`, `score`         |

The events fire only when a stored level changes, not on the first computation of a profile. No address data or other PII is included. See [Webhooks](./webhooks.md).

## Extensibility

The scoring engine uses a provider registry. Today Decabill registers the built-in providers `internal_billing` (customers), `internal_supplier` (suppliers), `internal_employee` (employees) and `account_security` (customers and employees). Additional providers can be added later for external credit systems, remote address validation, or other risk signals without replacing the admin API or snapshot model.

## Related

- [Customer profiles](./customer-profiles.md#detail-page)
- [Supplier profiles](./supplier-profiles.md#detail-page)
- [Employee profiles](./employee-profiles.md#detail-page)
