<!-- nav: Provider-Auswahl durch Kunden -->

# Provider-Auswahl durch Kunden

## Zweck

Servicetypen können einen oder mehrere **austauschbare Cloud-Provider** anbieten, die in der Registry dieselbe `compatibilityGroup` teilen. Tarife können diese Auswahl weiter einschränken und Kunden die Wahl des Providers beim Checkout ermöglichen (gleiches Muster wie bei der [Auswahl des Servertyps durch Kunden](../../../libs/domains/decabill/backend/feature-billing-manager/docs/customer-server-type-selection.md)).

## Provider-Kompatibilität

`GET /service-types/providers` liefert für jedes `ProviderDetail` die `compatibilityGroup`:

- Die eigenen Provider Hetzner und DigitalOcean verwenden `host-cloud-init`.
- Fehlt die Gruppe oder ist sie leer, ist der Provider nur mit sich selbst kompatibel (im Zweifel abgelehnt).
- Dynamische Metadaten-Plugins sollten `compatibilityGroup` setzen, wenn sie mit einem anderen Provider austauschbar sind.

## Felder des Servicetyps

| Feld               | Bedeutung                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `provider`         | ID des primären Providers (erster Eintrag von `allowedProviders`); `null` bei **Keiner** |
| `allowedProviders` | Geordnete IDs austauschbarer Provider; leer = Keiner (kein Cloud-Provider)               |

Regeln in der Admin-Oberfläche:

- Mehrfachauswahl mit einer dauerhaft vorhandenen Option **Keiner**.
- Die Auswahl von „Keiner“ entfernt alle Provider und hebt die Kompatibilitätsfilterung auf.
- Die Auswahl eines echten Providers hebt „Keiner“ auf und deaktiviert inkompatible Optionen (gleiche `compatibilityGroup`).
- Wird der letzte echte Provider abgewählt, wird automatisch „Keiner“ ausgewählt.
- `configSchema` wird aus den Registry-Metadaten des primären Providers aktualisiert, wenn sich der primäre Provider ändert.
- Die `providerDefaults` der Plattform akzeptieren Umgebungsschlüssel für **alle** ausgewählten Provider.

Webhook (Katalog, keine E-Mail-Vorlage): `service_type.allowed_providers_changed`.

## Felder des Tarifs

| Feld                             | Bedeutung                                                                                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `allowCustomerProviderSelection` | Bei true darf der Checkout `requestedConfig.provider` senden                                                                                                                                                                                |
| `allowedProviders`               | Teilmenge der Erlaubnisliste des Servicetyps. Mit Kundenauswahl: mindestens 2. Ohne Kundenauswahl und mit mehreren Providern am Typ: genau 1 (vom Administrator festgelegt). Bei nur einem Provider am Typ wird dieser Provider angenommen. |

Regeln:

- Nicht zulässig, wenn `serviceTypeId` null ist oder der Servicetyp keine Provider hat.
- Ist das Flag true, ist die Erlaubnisliste des Tarifs eine Teilmenge für Kunden (in der Admin-Oberfläche sind standardmäßig alle Provider des Typs ausgewählt). Der erste Eintrag ist der Standard beim Checkout, falls der Kunde keinen `provider` angibt.
- Ist das Flag false und hat der Servicetyp mehrere Provider, muss der Administrator im Tarif genau einen Provider festlegen; Bestellungen verwenden immer diesen Provider.
- Ist das Flag false und hat der Servicetyp nur einen Provider, wird dieser automatisch verwendet (keine Auswahl durch den Administrator nötig).
- Ältere Datensätze ohne Kundenauswahl und mit leerer Erlaubnisliste im Tarif greifen weiterhin auf den primären Provider des Servicetyps zurück, bis sie bearbeitet werden.
- Bei Provider-Auswahl durch Kunden und Preisen pro Servertyp setzen Sie `providerConfigDefaults.serverTypeByProvider`, damit jeder erlaubte Provider einen eigenen Standard-Servertyp hat.
- Bei Provider-Auswahl durch Kunden und Standortfeldern setzen Sie `providerConfigDefaults.geographyByProvider` auf dieselbe Weise (Standort- bzw. Regions-IDs pro Provider).

Webhook: `service_plan.allowed_providers_changed`.

## Bestell-API (`POST /subscriptions`)

1. Ist `allowCustomerProviderSelection` false, wird `provider` aus `requestedConfig` entfernt.
2. Ist es true, bleibt der vom Client übergebene `provider` erhalten (oder der Standard des Tarifs wird verwendet) und muss in `plan.allowedProviders` enthalten sein.
3. Der aufgelöste Provider wird in `configSnapshot.provider` geschrieben und steuert Verfügbarkeit, Standorte, Servertyp-Kataloge, Preis-Snapshots und Bereitstellung.
4. Die Prüfung gegen das Konfigurationsschema verwendet das registrierte Schema des **aufgelösten** Providers (Hetzner `location` bzw. DigitalOcean `region`).
5. Ausgewählte Addons, die mit dem aufgelösten Provider nicht kompatibel sind, werden in der Preisvorschau als ungültig markiert und im angelegten Abonnement weggelassen.

## Verfügbarkeit (`POST /availability/check`)

Ermittelt den Provider aus der Erlaubnisliste des Servicetyps und optional aus `requestedConfig.provider`. Es gibt keinen fest eingebauten Fallback auf Hetzner; lässt sich der Provider nicht auflösen, kommt 400 zurück.

## Öffentlicher Katalog

`PublicServicePlanOffering` enthält `allowCustomerProviderSelection` und `allowedProviders` für Checkout-Oberflächen.

## Zugehöriger Code

- `src/lib/utils/provider-selection.utils.ts`
- Controller für Servicetypen und Tarife, `subscription.service.ts`, `backorder.service.ts`, `availability.controller.ts`
- Migration `1776900000000_AddMultiProviderSelection`

## Kunden-Cloud-Konten

Mit Kunden-Cloud-Konten (Tarifmodus `optional` / `required`) bestimmt das gewählte Konto den Anbieter: Er muss in den `allowedProviders` des Tarifs stehen. Siehe [Kunden-Cloud-Konten](./customer-cloud-accounts.md).
