<!-- nav: Dynamische Provider-Plugins -->

# Dynamische Provider-Plugins

Erweitern Sie den Billing Manager zur Laufzeit um zusätzliche Zahlungsanbieter, Postdienstleister, Inkasso- und DNS-Provider, Bereitstellungs-Provider und Provider-Metadaten für die Billing-Oberfläche, ohne das Anwendungs-Image forken zu müssen.

## Übersicht

Decabill verwendet den gemeinsamen Loader `@forepath/shared/backend/util-dynamic-provider-registry`. Provider-Pakete können entweder **fest in den Deploy-Graph** des Billing Managers eingebaut oder **nach dem Build** in `DYNAMIC_PROVIDER_PLUGIN_PATH` eingebunden werden.

Diese Seite behandelt ausschließlich die Registries des **Decabill Billing Managers**.

## Registries

| Umgebungsvariable                   | Kritikalität | Registriert                                                                                                                                                                                                                                                                      |
| ----------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DYNAMIC_PAYMENT_PROCESSORS`        | kritisch     | Implementierungen von Zahlungsanbietern                                                                                                                                                                                                                                          |
| `DYNAMIC_BILLING_PROVIDER_METADATA` | optional     | Provider-Metadaten für die Admin-Oberfläche (Export `providerMetadata`)                                                                                                                                                                                                          |
| `DYNAMIC_BILLING_PROVIDER_MODULES`  | optional     | Provider-Module zur Laufzeit (`collectMeters`, optional `provision` / Lebenszyklus- / Katalog-Hooks, `jobs`, `migrations`, optional `nestModule`), getrennt von reinen Metadaten-Plugins                                                                                         |
| `DYNAMIC_ADDON_MODULES`             | optional     | Lebenszyklusmodule für Addons (`provision` / `teardown` / optional `collectMeters`, `configFields`, `meters`, `serviceTabs`, `childAddons`, `jobs`, `migrations`, `nestModule`)                                                                                                  |
| `DYNAMIC_INTEGRATED_STACK_MODULES`  | optional     | Module für integrierte Stacks (`buildUserData` / `buildUpdateCommand` / `serviceTabs` / `childAddons` / `jobs` / `migrations` / optional `nestModule`)                                                                                                                           |
| `DYNAMIC_SCRIPT_MODULES`            | optional     | Code-Module für Skripte, zugeordnet über den `key` der Vorlage (`serviceTabs`, `childAddons`, `jobs`, `migrations`, optional `nestModule`)                                                                                                                                       |
| `DYNAMIC_POSTAL_PROVIDERS`          | optional     | Postdienstleister (`PostalProvider`: `sendLetter`, Webhook-Signatur und Event-Zuordnung) neben dem eingebauten Pingen; Auswahl pro Mandant über `BILLING_DEFAULT_POSTAL_PROVIDER`, siehe [Postversand](./postal-delivery.md#eigene-dienstleister)                                |
| `DYNAMIC_COLLECTION_PROVIDERS`      | optional     | Inkasso-Provider (`CollectionProvider`: `submitCase`, optional Zurückziehen / direkte Zahlung, Webhook-Signatur und Event-Zuordnung) neben dem eingebauten `manual`; Auswahl pro Mandant über `BILLING_DEFAULT_COLLECTION_PROVIDER`, siehe [Inkasso-Provider](#inkasso-provider) |
| `DYNAMIC_DNS_PROVIDERS`             | optional     | DNS-Provider (`DnsProvider`: Zonen und Einträge) neben dem eingebauten Cloudflare; Auswahl pro Mandant über `BILLING_DEFAULT_DNS_PROVIDER`, siehe [DNS-Provider](#dns-provider)                                                                                                  |

Capability-Flags der Provider-Metadaten (alle **im Zweifel abgelehnt**: fehlen sie, gelten sie als `false`):

| Flag                          | Auf `true` setzen, wenn                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| `supportsAddons`              | Der Provider Hook-Punkte für Addons hat (Modul oder cloud-init)                    |
| `supportsServerTypeUpgrade`   | Ein Wechsel im laufenden Betrieb auf einen teureren Servertyp funktioniert         |
| `supportsServerTypeDowngrade` | Ein Wechsel im laufenden Betrieb auf einen günstigeren Servertyp funktioniert      |
| `supportsOsImageSelection`    | Das Modul `getOsImages` implementiert und `provision` das gewählte Image verwendet |

Optionale Metadaten für austauschbare Provider an einem Servicetyp:

| Feld                 | Bedeutung                                                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compatibilityGroup` | Gemeinsame Gruppen-ID (z. B. `host-cloud-init` für die eingebauten Provider). Fehlt sie oder ist sie leer, ist der Provider nur mit sich selbst kompatibel. |

Siehe [Provider-Auswahl durch Kunden](./customer-provider-selection.md), [Add-ons](./addons.md) und [Konfigurationsänderung von Abonnements](./subscription-config-change.md). Betreiber, die dynamische Provider ausliefern, müssen die Flags für den Servertypwechsel explizit setzen; die eingebauten Provider registrieren sie bereits.

### Betriebssystem-Images

Provider-Module können den optionalen Hook `getOsImages(providerDefaults)` implementieren, der `OsImageDto[]` liefert (`id` = kanonische `<distribution>-<version>` wie `ubuntu-26.04`, `providerImage` = die eigene Image-Referenz des Providers, `distribution`, `version`, `label`, `architectures`, optional `regions` und `deprecated`). Die Betriebssystemwahl ist nur aktiv, wenn die Metadaten zusätzlich `supportsOsImageSelection: true` setzen; andernfalls liefert der Katalog-Endpoint `[]`, Tarife bieten für den Provider keine Betriebssystemwahl an und `provision` erhält keine Image-Schlüssel (der Provider verwendet sein eigenes Standard-Image). Servertypen sollten `architecture` (`x86` oder `arm`) melden, damit nur passende Images angeboten werden.

Ist die Betriebssystemwahl aktiv, erhält `provision` in seiner Konfiguration `osImage` (kanonische ID) und `osImageProviderRef` (das `providerImage` aus dem Katalog); Positionen ohne ermitteltes Image erhalten `ubuntu-26.04`. Unbekannte Referenzen sollten defensiv abgebildet und freie Zeichenketten nie an die Provider-API weitergegeben werden.

Module für integrierte Stacks (`DYNAMIC_INTEGRATED_STACK_MODULES`) können `compatibleOsImages` deklarieren (exakte IDs, Globs wie `ubuntu-*` oder Versionsvergleiche wie `ubuntu>=24.04`; fehlend oder leer = jedes Image). Die Liste ist für Admins schreibgeschützt (integriertes Skript des Stacks in `GET /scripts`) und schränkt die mit dem Stack angebotenen Images ein. Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

Addon-Module können `configFields` deklarieren (Metadaten für Umgebungsvariablen im script-Stil). Decabill speichert diese Liste beim Anlegen und Aktualisieren im `configSchema` des Katalog-Addons; Administratoren setzen nur verschlüsselte Standardwerte. Bei der Bestellung werden die `addonConfigs` des Kunden mit den Standardwerten und zufällig erzeugten Werten in `configSnapshot` für `provision` / `teardown` zusammengeführt.

### Unter-Add-ons

Addon-Module (`BillingAddonModule`), Skript-Module (`ScriptModule`) und Module für integrierte Stacks (`IntegratedStackModule`) können `childAddons?: DeclaredChildAddon[]` mit `{ addonKey: string; mandatory?: boolean }` deklarieren. Die Schlüssel sind Schlüssel von Katalog-Add-ons des Mandanten und werden zur Laufzeit aufgelöst; Schlüssel ohne aktives Katalog-Add-on werden mit einer Warnung übersprungen, doppelte Schlüssel zusammengeführt („verpflichtend“ gewinnt).

| Modul                                               | Wirkung einer Deklaration                                                                                       |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Addon-Modul (`DYNAMIC_ADDON_MODULES`)               | Ergänzt die am Katalog-Add-on gespeicherten Unter-Add-ons; gesperrt angezeigt, Admins können weitere hinzufügen |
| Script-Modul (`DYNAMIC_SCRIPT_MODULES`)             | Ergänzt die an der Skript mit demselben `key` gespeicherten Unter-Add-ons; gesperrt angezeigt                   |
| Externer Stack (`DYNAMIC_INTEGRATED_STACK_MODULES`) | Ersetzt die Unter-Add-ons seines integrierten Skripts; schreibgeschützt (`childAddonsEditable: false`)          |

Hauseigene integrierte Stacks deklarieren keine Unter-Add-ons; Admins pflegen sie am integrierten Skript des Stacks. Siehe [Add-ons: Unter-Add-ons](./addons.md#unter-add-ons).

### Deklarierte Zähler und Erfassung

- Metadaten-Pakete (`DYNAMIC_BILLING_PROVIDER_METADATA`) und Addon-Module können `meters` (einschließlich optionalem `collectionIntervalMs`) für den Katalogabgleich deklarieren.
- **Provider-Module** zur Laufzeit (`DYNAMIC_BILLING_PROVIDER_MODULES` sowie die Contributor-Module der eingebauten Provider) implementieren `collectMeters(ctx)` und können ebenfalls `meters` deklarieren (bei der Ermittlung der Intervalle hat die Laufzeitangabe für denselben Schlüssel Vorrang vor den Metadaten). Module mit `provision` werden über den `ProvisioningDispatchService` geleitet.
- Addon-Module können optional `collectMeters` für Zähler mit `collectionIntervalMs` implementieren.
- Zum BullMQ-Job meter-collect siehe [Nutzungszähler](./usage-meters.md).

### Contributor-Jobs und Plugin-Migrationen

**Code-Module** für Addons, integrierte Stacks, Skripte und **Provider** können Folgendes deklarieren:

- `jobs?: ContributorJobDefinition[]`: regelmäßige Arbeit im Worker (`key` als Slug, `intervalMs` 15 s bis 24 h, optional `isEnabled`, `run({ tenantId, now, source, sourceKey })`). Doppelte Kombinationen `(source, sourceKey, key)` und reservierte Schlüssel (`coordinator`, `unit`) werden bei der Registrierung abgelehnt.
- `migrations?: Array<new () => MigrationInterface>`: zusätzliches SQL, das bei `QUEUE_ROLE=api|all` **nach** den TypeORM-Migrationen des Hosts ausgeführt wird. Die Einträge landen in der TypeORM-Tabelle `migrations` als `plugin__{source}__{sourceKey}__{ClassName}`. Bei Fehlern wird abgebrochen; SQL wird nie protokolliert.

**Entity-Klassen** von Plugins werden nicht in TypeORM `forRoot` eingebunden (die Konfiguration ist vor `onModuleInit` von Nest bereits festgelegt). Plugins speichern Daten mit SQL, das sie selbst migrieren, oder nutzen eigene Tabellen von Decabill mit. Es gilt dieselbe Vertrauensgrenze wie bei `DYNAMIC_ADDON_MODULES` (vom Betreiber bereitgestellte Pakete).

### Contributor-Nest-Module (`nestModule`)

**Code-Pakete** für Addons, integrierte Stacks, Skripte und **Provider** können außerdem eine Nest-`@Module`-Klasse als **`nestModule`** exportieren, dazu **`contributorKey`** (oder einen Umgebungsalias wie `acme-ops=@pkg`). API und Worker laden diese Klassen **vor** `NestFactory.create` (`AppModule.register` / `BillingModule.withContributors`), sodass sich Controller und `@WebSocketGateway()`-Provider wie eigener Code registrieren.

Die eigenen **Bereitstellungs-Provider** (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) und **integrierten Stacks** (Agenstra Controller, Agenstra Manager, Decabill Billing) sind Contributor-Nest-Module. Provider registrieren Metadaten und Laufzeit-Hooks in `onModuleInit`; Stacks registrieren `IntegratedStackModule` mit **`buildUserData`**. `ProvisioningDispatchService` und `ScriptDispatchService` lösen registrierte Module zur Laufzeit über ID bzw. Schlüssel auf; fehlende Hooks führen zur Ablehnung. Pakete der Betreiber in `DYNAMIC_BILLING_PROVIDER_MODULES` / `DYNAMIC_INTEGRATED_STACK_MODULES` können auf dieselbe Weise vollständige Produkte ausliefern (`createProvider` mit Hooks, optional `nestModule`).

**Hooks für Sperren.** Provider-Module können `suspendServer(serverId, credentials)` implementieren, das einen JSON-serialisierbaren `ProviderSuspensionState` ohne Secrets zurückgibt (bei Servern `{ wasRunning, previousStatus }`), sowie `unsuspendServer(serverId, state, credentials)`, das diesen Zustand wiederherstellt. Beide sind erforderlich: Provider ohne diese Hooks erhalten reine Decabill-Sperren (Kundenaktionen werden blockiert, beim Provider ändert sich nichts). `createPowerStateSuspensionHooks({ getServerInfo, stopServer, startServer })` aus `@forepath/decabill/backend` erzeugt das Paar aus Ausschalten und Wiederherstellen, das die Module der eingebauten Provider verwenden. Siehe [Servicedetails](./service-details.md#sperrung).

**Erlaubnisliste für Pfade, im Zweifel abgelehnt** (normalisiert, ohne führenden Schrägstrich). Akzeptiert werden nur diese Präfixe, wobei `{sourceKey}` dem Slug des Contributor-Schlüssels entspricht:

- `subscriptions/:subscriptionId/items/:itemId/{sourceKey}`
- `admin/billing/subscriptions/:subscriptionId/items/:itemId/{sourceKey}`
- `contributor/{source}/{sourceKey}`, wobei `{source}` `addon`, `integrated`, `script` oder `provider` ist
- `admin/billing/contributor/{source}/{sourceKey}`

Doppelte Kombinationen `(source, sourceKey)` oder doppelte Controller-Pfade werden bei der Registrierung abgelehnt. Plugin-Routen werden **nicht** automatisch in die eigene `openapi.yaml` übernommen. Im [MCP-Server](./mcp-server.md) erscheinen sie automatisch; exportieren Sie neben `nestModule` ein OpenAPI-Dokument als **`openapi`**, um ihnen dort Namen, Beschreibungen und Parameter zu geben. `x-mcp-access: read` oder `delete` an einer Operation überschreibt die aus der Methode abgeleitete Zugriffsart (`GET` liest, `DELETE` löscht, alles andere schreibt). Der globale `TenantUserGuard` gilt weiterhin; Plugin-Controller müssen `@RequireScopes` deklarieren und für jede Route angeben, wer sie aufrufen darf: `@UsersRoles` für Administratoren, `@SignedIn` für alle angemeldeten Benutzer, `@RequireInteractiveSession` nur für Browser-Sitzungen oder `@Public({ reason, protectedBy })`. Pakete ohne diese Angabe funktionieren weiter (alle angemeldeten Benutzer dürfen die Route aufrufen, wie bisher), und das Protokoll nennt ihre Routen beim Start.

Die Angular-Oberfläche kann zur Laufzeit keine unbekannten Bundles laden (keine Module Federation). Contributor-Tabs, Seiten (`pages`), zusätzliche Routen, NgRx und Navigationseinträge werden **zur Build-Zeit** eingebunden (`FIRST_PARTY_CONTRIBUTOR_UI_MODULES` in der Billing Console). Ein `DYNAMIC_FRONTEND_*` gibt es nicht.

Siehe [Servicedetails](./service-details.md) und [Container](./container-manager.md).

Dispatcher (nicht ein eigener BullMQ-Jobname pro Plugin):

| Variable                               | Zweck                                                                                               |
| -------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `BILLING_CONTRIBUTOR_COLLECT_ENABLED`  | Standard `true`; mit `false` wird der Coordinator deaktiviert                                       |
| `BILLING_CONTRIBUTOR_COLLECT_INTERVAL` | Takt des Coordinators in ms (Standard `30000`); jeder Job nutzt weiterhin sein eigenes `intervalMs` |

Siehe [Servicedetails](./service-details.md) und [Container](./container-manager.md).

Gemeinsame Feineinstellungen:

| Variable                          | Zweck                                                                |
| --------------------------------- | -------------------------------------------------------------------- |
| `DYNAMIC_PROVIDERS_FAIL_FAST`     | Bei `true` brechen kritische Registries den Start bei Ladefehlern ab |
| `DYNAMIC_PROVIDER_PLUGIN_PATH`    | Absoluter Plugin-Stammpfad im Container                              |
| `DYNAMIC_PROVIDER_PLUGIN_INSTALL` | Kommagetrennte `npm install`-Ziele beim Start                        |

**Produktion:** Setzen Sie `DYNAMIC_PROVIDERS_FAIL_FAST=true`, wenn `DYNAMIC_PAYMENT_PROCESSORS` nicht leer ist.

## Auflösungsreihenfolge

Für jeden `DYNAMIC_*`-Eintrag geht der Loader so vor:

1. **Fest eingebaut**: Das Paket wird aus `/app/package.json` aufgelöst (Build-Graph des Images)
2. **Plugin-Pfad**: Das Paket wird über den Namen in `package.json` unter `DYNAMIC_PROVIDER_PLUGIN_PATH` gesucht
3. **Fehler**: Der Eintrag wird protokolliert und übersprungen, oder der Start wird abgebrochen, wenn die Registry kritisch und Fail-Fast aktiviert ist

Existiert dasselbe Paket an beiden Orten, hat die fest eingebaute Variante Vorrang.

```mermaid
flowchart TD
    env[DYNAMIC_* entry] --> parse[parseProviderPackageSpec]
    parse --> resolve[resolveProviderLoadTarget]
    resolve --> baked{"In /app eingebaut?"}
    baked -->|ja| loadBaked[loadProviderModule]
    baked -->|nein| plugin{Plugin-Pfad gesetzt?}
    plugin -->|ja| index["Index nach Name in package.json"]
    index --> loadPlugin[Aus dem Dateisystem laden]
    plugin -->|nein| fail[Überspringen oder Fail-Fast]
    loadBaked --> register[registerDynamicProviders]
    loadPlugin --> register
```

## Konfigurationsformat

```bash
# alias=@package/specifier
DYNAMIC_PAYMENT_PROCESSORS=acme=@forepath/decabill/backend/payment-acme

# PascalCase alias selects named class export
DYNAMIC_BILLING_PROVIDER_METADATA=AcmeMeta=@forepath/decabill/backend/billing-provider-acme

# bare specifier
DYNAMIC_PAYMENT_PROCESSORS=@forepath/decabill/backend/payment-acme

# file: entry relative to plugin path
DYNAMIC_PAYMENT_PROCESSORS=acme=file:payment-acme
```

Erlaubte Präfixe für Paketnamen: `@forepath/`, `@decabill/`. Kombinieren Sie `file:` im selben Eintrag nicht mit einem `@forepath/`-Specifier.

## Vertrag für Plugin-Pakete

Externe Pakete müssen eines der folgenden Elemente exportieren:

1. **`createProvider`** (bevorzugt): `(moduleRef: ModuleRef) => T | Promise<T>`
2. **Benannte PascalCase-Klasse** über den Alias des Eintrags oder `package.json`:

```json
{
  "forepath": {
    "providerExport": "AcmePaymentProcessor"
  }
}
```

Contributor-Pakete (Addons / Stacks / script) können zusätzlich **`nestModule`** (eine Nest-`@Module`-Klasse) und **`contributorKey`** exportieren. `createProvider` ist nicht erforderlich, wenn das Paket nur HTTP ausliefert.

Metadaten-Pakete für die Billing-Oberfläche exportieren ein **`providerMetadata`**-Array, das mit dem Provider-Registry-Service kompatibel ist.

Deklarieren Sie Nest und Host-Abhängigkeiten als **peerDependencies**, die aus `/app/node_modules` aufgelöst werden.

## Zahlungsanbieter

Zahlungsanbieter implementieren das Interface `PaymentProcessor`:

- Registrierung bei `PaymentProcessorFactory` beim Bootstrap des Moduls
- Anlegen von Checkout-Sessions und Verarbeiten von Webhooks für den jeweiligen Anbieter
- Bereitstellen eines eindeutigen `type`-Strings, der `BILLING_DEFAULT_PAYMENT_PROCESSOR` entspricht
- Implementieren von `supportsAutoPayment()` (`false`, sofern keine Abbuchung ohne Sitzung unterstützt wird)
- Wird die automatische Zahlung unterstützt, Implementieren von `createSetupSession` und `chargeOffSession`

Eingebaut: `stripe` über `StripePaymentProcessor`. Siehe [Zahlungsabwicklung](./payment-processing.md) und [Automatische Abrechnung](./auto-billing.md).

## Postdienstleister

Postdienstleister implementieren das Interface `PostalProvider` (exportiert aus `@forepath/decabill/backend`) und werden beim Bootstrap des Moduls bei `PostalProviderFactory` registriert (`DYNAMIC_POSTAL_PROVIDERS`, optional: ein Ladefehler blockiert den Start nie):

- Ein eindeutiges `getType()` (Kleinbuchstaben, `[a-z0-9_-]`, zugleich Pfadsegment des Webhooks), das `BILLING_DEFAULT_POSTAL_PROVIDER` entspricht, und ein `getDisplayName()` bereitstellen
- `isConfigured()` und alle anderen Aufrufe lesen ihre Einstellungen bei jedem Aufruf im Mandantenkontext, sodass jeder Mandant ein eigenes Konto beim Anbieter nutzen kann
- `sendLetter()` erhält das druckfertige PDF (einschließlich Deckblatt) und gibt die Brief-ID des Anbieters zurück; werfen Sie `PostalProviderError` mit `retryable`, um vorübergehende Fehler (vom Spooler erneut versucht) von Ablehnungen zu unterscheiden
- Webhooks treffen unter `POST /api/webhooks/postal/{type}` ein: `extractWebhookLetterId()` ermittelt den Brief (und dessen Mandanten) aus dem ungeprüften Body, `verifyWebhookSignature()` prüft die Signatur mit dem Schlüssel dieses Mandanten, `parseWebhookEvent()` überträgt den geprüften Body auf den Lebenszyklus des Briefs

Eingebaut: `pingen` über `PingenPostalProvider`. Siehe [Postversand](./postal-delivery.md).

## Inkasso-Provider

Inkasso-Provider (Inkassounternehmen mit API) implementieren das Interface `CollectionProvider` (exportiert aus `@forepath/decabill/backend`) und werden beim Bootstrap des Moduls bei `CollectionProviderFactory` registriert (`DYNAMIC_COLLECTION_PROVIDERS`, optional: ein Ladefehler blockiert den Start nie):

- Ein eindeutiges `getType()` (Kleinbuchstaben, `[a-z0-9_-]`, zugleich Pfadsegment des Webhooks), das `BILLING_DEFAULT_COLLECTION_PROVIDER` entspricht, und ein `getDisplayName()` bereitstellen
- `isConfigured()` und alle anderen Aufrufe lesen ihre Einstellungen bei jedem Aufruf im Mandantenkontext, sodass jeder Mandant ein eigenes Konto beim Inkassounternehmen nutzen kann
- `submitCase()` erhält die Falldaten, die Fallakte (PDF- und JSON-Export mit ihren Speicherschlüsseln) und einen `idempotencyKey` pro Fall (Wiederholungen dürfen keinen zweiten Fall anlegen) und gibt die Fall-ID des Providers (`externalId`) sowie optional den Namen des Inkassounternehmens zurück; werfen Sie `CollectionProviderError` mit `retryable`, um vorübergehende Fehler von Ablehnungen zu unterscheiden (der Fall wird mit Begründung als `failed` markiert und kann erneut versucht werden)
- Optional: `withdrawCase()` (wird verwendet, wenn ein Administrator den Fall als `withdrawn` schließt) und `reportDirectPayment()` (der Schuldner hat direkt an den Gläubiger gezahlt)
- Webhooks treffen unter `POST /api/webhooks/collection/{type}` ein (öffentlich, Raw Body bis 256 KB): `extractWebhookCaseId()` ermittelt den Fall (und dessen Mandanten) aus dem ungeprüften Body, `verifyWebhookSignature()` prüft die Signatur aus dem von `getWebhookSignatureHeader()` benannten Header (Standard `x-signature`) mit dem Secret dieses Mandanten, `parseWebhookEvents()` überträgt den geprüften Body auf Fall-Events (`payout` mit `amount` und `commission`, `status`, `closed` mit `outcome`), jeweils mit eindeutiger `eventId` für die Idempotenz. Unbekannte Fälle werden ohne Wirkung bestätigt; eine falsche Signatur wird mit 401 beantwortet

Eingebaut: `manual` über `ManualCollectionProvider` (Fallakte für jedes Inkassounternehmen, optional per E-Mail an `COLLECTION_AGENCY_EMAIL`; Auszahlungen und Ergebnisse erfassen Administratoren). Siehe [Mahnwesen und Inkasso](./dunning.md#übergabe-an-das-inkasso).

## DNS-Provider

DNS-Provider implementieren das Interface `DnsProvider` (exportiert aus `@forepath/decabill/backend`) und werden beim Bootstrap des Moduls bei `DnsProviderFactory` registriert (`DYNAMIC_DNS_PROVIDERS`, optional: ein Ladefehler blockiert den Start nie):

- `getType()` (eindeutig, `[a-z0-9-]`, bis 63 Zeichen, entspricht `BILLING_DEFAULT_DNS_PROVIDER` und dem `providerType` der Zonen; eine spätere Registrierung desselben Typs ersetzt die frühere) und `getDisplayName()`
- `getCapabilities()`: unterstützte `recordTypes`, `zoneCreation` (kann Zonen anlegen und löschen, nötig für Kundendomains) und `proxied` (Proxy für `A` / `AAAA` / `CNAME`)
- `isConfigured()` und alle anderen Aufrufe lesen ihre Einstellungen bei jedem Aufruf im Mandantenkontext, sodass jeder Mandant ein eigenes Konto beim Provider nutzen kann
- `isValidZoneRef(ref)`: Syntaxprüfung einer Zonenreferenz, vor jedem Aufruf beim Provider
- Zonen: `getZone(ref)`, optional `findZoneByName(name)`, `createZone(name)` und `deleteZone(ref)`; Zonen liefern `ref`, `name`, `status` (`pending` | `active` | `error`) und `nameservers`
- Einträge: `listRecords(ref, filter?)`, `getRecord(ref, id)`, `createRecord(ref, input)`, `updateRecord(ref, id, input)`, `deleteRecord(ref, id)`; Namen sind absolut, in Kleinbuchstaben und ohne abschließenden Punkt, TTL `1` bedeutet automatisch
- Werfen Sie `DnsProviderError` mit `retryable` (und dem HTTP-`status` des Providers, falls bekannt); Meldungen dürfen keine Zugangsdaten enthalten
- Optional `accounts` (`DnsProviderAccounts`): Kunden dürfen eigene Konten verbinden ([eigene DNS-Konten](./dns-manager.md#eigene-dns-konten)). `fields` nennt die Zugangsdatenfelder; `bind(credentials)` liefert den an ein Konto gebundenen Provider mit `verifyCredentials()` (wirft nie), `listZones()`, `findZoneByName()` und `createZone()`. Er muss genau diese Zugangsdaten verwenden, nie die des Betreibers, und Zonen außerhalb des Kontos als nicht gefunden behandeln

Decabill prüft Namen und beschränkt sie auf die Zone oder Subdomain, bevor der Provider aufgerufen wird; ein Provider darf trotzdem nie außerhalb der übergebenen Zonenreferenz handeln. Eingebaut: `cloudflare` über `CloudflareDnsProvider`. Siehe [DNS](./dns-manager.md).

## Provider-Einstellungen

Jede Provider-Art kann in einem optionalen Array `settings` Einstellungen für die Konsole deklarieren: DNS-Provider, Zahlungsanbieter, Postdienstleister, Inkasso-Provider und Bereitstellungs-Provider-Module (`DYNAMIC_BILLING_PROVIDER_MODULES`). Sie erscheinen unter **Administration → Einstellungen → Anbieter** in der Kategorie der Provider-Art (Bereitstellung, DNS, Zahlung, Post, Inkasso), gruppiert unter dem Anzeigenamen des Providers. Add-on-Module (`DYNAMIC_ADDON_MODULES`) deklarieren `settings` genauso; jedes Modul erhält einen eigenen Tab unter **Administration → Einstellungen → Add-ons → <displayName>** (Kategorie `addons_<Modulschlüssel>`).

| Feld                                                                                            | Bedeutung                                                                                                    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `key`                                                                                           | Schlüssel in Großbuchstaben (`[A-Z][A-Z0-9_]`, 3 bis 64 Zeichen), gelesen aus der Umgebung bzw. dem Override |
| `type`                                                                                          | Typ der Einstellung (`string`, `secret`, `boolean`, `integer`, `number`, `enum`, `url`, …)                   |
| `scope`                                                                                         | `tenant` (Standard) oder `global`                                                                            |
| `title`, `description`                                                                          | Ersatzbezeichnungen für die Konsole                                                                          |
| `options`, `min`, `max`, `defaultValue`, `maxLength`, `pattern`, `httpsOnly`, `restartRequired` | Validierung und Verhalten wie bei eingebauten Einstellungen                                                  |

Schlüssel des eingebauten Katalogs haben Vorrang (der Plugin-Eintrag wird ignoriert). Ungültige oder reservierte Schlüssel werden mit einer Warnung abgelehnt, etwa `ENCRYPTION_KEY`, `PORT`, `NODE_ENV` und die Präfixe `DB_`, `DATABASE_`, `TYPEORM_`, `DYNAMIC_`, `TENANTS`, `KEYCLOAK_`, `JWT_`, `CORS_`, `AUTH_`, `SESSION_`, `VALKEY_`, `REDIS_`, `OPENSEARCH_`, `FILE_STORAGE_`, `S3_`, `RATE_LIMIT`, `THROTTLE`. Bei doppelten Schlüsseln verschiedener Provider gilt der erste. Lesen Sie die Werte bei jedem Aufruf im Mandantenkontext, damit Mandanten-Overrides wirken.

## Service-Metriken

Provisioning-Provider-Module (`DYNAMIC_BILLING_PROVIDER_MODULES`) können `getServerMetrics(serverId, query, credentials?)` implementieren, Add-on-Module (`DYNAMIC_ADDON_MODULES`) `getMetrics(ctx, query)`. Beide liefern `MetricChart[]` im gemeinsamen Diagrammformat; Decabill bereinigt das Ergebnis und zeigt es im Abschnitt Monitoring des Tabs Details eines Services. Beide Hooks sind optional. Siehe [Service-Metriken](./service-metrics.md).

## Hooks für Add-on-Module

Neben `provision` / `teardown` kann ein Add-on-Modul (`BillingAddonModule`, `DYNAMIC_ADDON_MODULES`) über optionale Hooks an den Host andocken, sodass sein Code im Modul bleibt:

| Hook                     | Zweck                                                                                                                                                                                                                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `serviceTabs`            | Tabs in den Servicedetails, solange das Add-on aktiv ist                                                                                                                                                                                                                                                                            |
| `jobs`                   | Wiederkehrende Worker-Jobs (Contributor-Erfassung)                                                                                                                                                                                                                                                                                  |
| `getMetrics`             | Standarddiagramme für den Abschnitt Monitoring                                                                                                                                                                                                                                                                                      |
| `settings`               | Konsolen-Einstellungen unter **Administration → Einstellungen → Add-ons → <displayName>**, ein Tab je Modul (Regeln wie bei Provider-Einstellungen)                                                                                                                                                                                 |
| `onPlanSaved(ctx)`       | Wird beim Speichern eines Tarifs aufgerufen (z. B. um auf die Add-on-Listen des Tarifs zu reagieren); darf den Tarif nicht ändern                                                                                                                                                                                                   |
| `getServiceSummary(ctx)` | Kleine JSON-Zusammenfassung in den Positionsdetails als `addonSummaries[moduleKey]`; nur zwischengespeicherte Werte, keine Fernaufrufe                                                                                                                                                                                              |
| `requiredModules`        | Harte Abhängigkeit von anderen Modulen auf demselben Service (`[{ moduleKey }]`): kommt mit dem abhängigen Modul hinzu, wird vor ihm bereitgestellt und nie mit ihm entfernt. Siehe [Modulabhängigkeiten und Laufzeit-Guards](./addons.md#modulabhängigkeiten-und-laufzeit-guards)                                                  |
| `guards`                 | `canActivate(ctx)` / `canDeactivate(ctx)` liefern `{ allowed: true }` oder `{ allowed: false, code, message }`; laufen bei Bestellung, Konfigurationsänderung und Ausführung (Timeout 5 s, Ablehnung = `ADDON_GUARD_REFUSED`). Siehe [Modulabhängigkeiten und Laufzeit-Guards](./addons.md#modulabhängigkeiten-und-laufzeit-guards) |
| `readiness(ctx)`         | `ready`, `pending` oder `failed` für einen Service; abhängige Module warten im Hintergrund darauf (`AddonRuntimeGuardService.whenReady`). Siehe [Modulabhängigkeiten und Laufzeit-Guards](./addons.md#modulabhängigkeiten-und-laufzeit-guards)                                                                                      |
| `navigationEntries`      | Eigene Bereiche in der Seitenleiste (`customer` oder `admin`) mit `id`, `area`, `label`, `icon`, `order` und optionalem `isVisible(ctx)`, je Benutzer aufgelöst über `GET /contributor/navigation`. Siehe [Navigationseinträge](./addons.md#navigationseinträge)                                                                    |

Konsolen-Module (`ContributorUiModule`) bringen die Tab-Komponente, ihren NgRx-Store und die übersetzten Bezeichnungen ihrer Einstellungen (`settingLabels`) mit. Für `navigationEntries` registrieren sie `pages` je Eintrags-ID (`{ area, routes, label?, title? }`), eingehängt unter `/addons/<id>` (Kunde) oder `/administration/extensions/<id>` (Admin); siehe [Navigationseinträge](./addons.md#navigationseinträge). Der eigene Container ist so aufgebaut (siehe [Container](./container-manager.md)).

## Module für integrierte Stacks

Ein integrierter Stack (`IntegratedStackModule`, hauseigener Contributor oder `DYNAMIC_INTEGRATED_STACK_MODULES`) ist eigenständig: Der Kern listet keine Stacks, alles Stack-spezifische deklariert das Modul. Decabill hält je Stack in jedem Mandanten ein integriertes Skript (siehe [Skripte: Integrierte Skripte](./scripts.md#integrierte-skripte)); Tarife bieten es als `integrated:<key>` an.

| Feld                          | Zweck                                                                                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`                         | Stack-Schlüssel (`^[a-z][a-z0-9-]{0,63}$`, nicht `custom` / `none`), als `service` in Tarifen und Positionen gespeichert                     |
| `displayName`, `description`  | Vorgaben für Name und Beschreibung des integrierten Skripts (Admins können es umbenennen)                                                    |
| `legacyKeys`, `legacyDefault` | Frühere Schlüssel in alten Daten; `legacyDefault` kennzeichnet den Stack, den alte Daten ohne `service` meinen (nur ein Stack)               |
| `productConfigFields`         | Produktfelder des Provider-Schemas, die der Stack liest (z. B. `authenticationMethod`, `oidc`, `smtp`); nur für ihn angezeigt                |
| `authenticationMethods`       | Unterstützte Werte von `authenticationMethod` (`users`, `api-key`, `oidc`, `saml`), in dieser Reihenfolge im Bestellformular angeboten       |
| `capabilities`                | Funktionen der Serviceseite, z. B. `consoleLink` (der Stack stellt eine Konsole unter dem Hostnamen des Service bereit)                      |
| `prepareOrderConfig(config)`  | Normalisiert die zusammengeführte Bestellkonfiguration vor dem Speichern (z. B. nicht unterstützte Werte); Bestellungen und Nachbestellungen |
| `assertOrderConfig(config)`   | Prüfung bei der Bestellung mit den Bereitstellungsregeln; eine `HttpException` (z. B. `BadRequestException`) lehnt die Bestellung ab         |
| `buildUserData(ctx)`          | cloud-init-User-Data; Stacks ohne diese Funktion werden gelistet, lassen sich aber nicht anbieten                                            |
| `buildUpdateCommand()`        | Update-Befehl auf bereitgestellten Hosts (geplante Aktualisierung)                                                                           |
| `serviceTabs`, `childAddons`  | Tabs der Servicedetails und deklarierte Unter-Add-ons                                                                                        |
| `compatibleOsImages`          | Betriebssystem-Images, auf denen die User Data funktionieren (für Admins schreibgeschützt)                                                   |
| `jobs`, `migrations`          | Contributor-Jobs und Plugin-Migrationen                                                                                                      |

Die Registry (`IntegratedStackRegistryService`), die Schlüssel-Helfer und die Fabriken der hauseigenen Stacks (`createAgenstraControllerStackModule` und weitere) werden aus `@forepath/decabill/backend` exportiert. Bestellungen, Tarife und Dispatch akzeptieren nur registrierte Stacks: Ein unbekannter oder nicht mehr geladener Stack wird bei der Bestellung mit 400 abgelehnt, lässt sich nicht in einem Tarif speichern und schlägt bei der Bereitstellung geschlossen fehl.

## Kunden-Cloud-Konten

Anbieter-Metadaten können Kunden-Cloud-Konten unterstützen (Kunden betreiben Dienste in ihrem eigenen Anbieter-Konto):

- `supportsCustomerCloudAccounts: true` in den Metadaten (`ProviderDetailDto`) und ein Hook `verifyCredentials(credentials)` am Laufzeitmodul, der die Zugangsdaten ohne Seiteneffekte prüft und `{ valid, error }` meldet (`credentials_rejected`, `credentials_read_only`, `credentials_missing`, `provider_unreachable`).
- Die Zugangsdatenfelder sind die `envDefaultFields` der Metadaten; `accountScopedConfigKeys` nennt Konfigurationsschlüssel, die auf Ressourcen des Plattform-Kontos verweisen (bei Kunden-Cloud-Diensten entfernt).
- Hooks erhalten für Kunden-Cloud-Dienste `ProvisioningCredentials` mit `strict: true` und dürfen dann nie auf ihr eigenes Env-Token zurückfallen (`requireProviderApiToken` wirft bei strikten Zugangsdaten ohne Token). Katalog-Hooks erhalten eine Anbietervorgaben-Map ohne Env-Rückfall (`resolveProviderEnvValue`).

Siehe [Kunden-Cloud-Konten](./customer-cloud-accounts.md).

## Registrare

Ein Provider mit `kind: 'domain'` in den Metadaten ist ein Registrar: Er verkauft [Domains](./domains.md) statt Server. Das Laufzeitmodul exportiert dann einen `registrar`-Client statt der Server-Hooks. Der Client meldet, was ein Registrar und eine Endung können (`capabilities`), und arbeitet je Aufruf an einer Domain. Kostenpflichtige Aufrufe müssen sich nachträglich zuordnen lassen: Der Host schlägt eine Domain nach, bevor er eine Anfrage mit verlorener Antwort wiederholt, und die Fehlerarten `transient`, `rejected` und `unclear` müssen unterscheidbar sein. Registrare setzen nie Preise, Rechnungen oder Abonnementstatus.

## Billing-Provider-Metadaten

`DYNAMIC_BILLING_PROVIDER_METADATA` ergänzt `GET /service-types/providers` um Einträge für Dropdowns der Admin-Oberfläche und die Darstellung von Konfigurationsschemas, ohne dass dasselbe Paket die vollständige Bereitstellung implementieren muss.

Das optionale `providerMetadata.meters` (und dasselbe Feld in `ProviderDetail`) deklariert erforderliche Nutzungszähler. Beim Anlegen und Aktualisieren eines Servicetyps stellt Decabill die Katalogeinträge über den `key` sicher und hängt sie als nicht entfernbar an `billing_service_type_meters` an (`source=provider`, `required=true`). Produkte, die sich über dieselbe Metadatenschnittstelle registrieren, deklarieren Zähler auf dieselbe Weise. Siehe [Nutzungszähler](./usage-meters.md).

Über `DYNAMIC_ADDON_MODULES` registrierte Addon-Module können `meters` auf dieselbe Weise deklarieren; diese werden als `source=module`, `required=true` mit `billing_addon_meters` abgeglichen.

Die eingebauten Provider (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) registrieren sich immer; nutzbar sind sie, sobald vollständige Zugangsdaten vorliegen (siehe [Nutzbare Provider](./customer-provider-selection.md#nutzbare-provider)). Sie setzen `supportsAddons`, `supportsServerTypeUpgrade` und `supportsServerTypeDowngrade` auf `true` (Vultr unterstützt keine Verkleinerung).

Dynamische Metadaten-Pakete, die `changeServerType` im laufenden Betrieb implementieren (oder kapseln), müssen die passenden Flags für Upgrade/Downgrade exportieren. Bleiben beide ungesetzt, bleibt der Servertypwechsel während der Laufzeit bei Berechtigungsprüfung, Vorschau und Übermittlung deaktiviert, selbst wenn andere Provider-APIs funktionieren.

## Fest eingebaute Plugins

1. Fügen Sie das Provider-Paket dem Deploy-Graph des Billing Managers hinzu
2. Setzen Sie die passende `DYNAMIC_*`-Variable
3. Bauen Sie das Container-Image neu

## Nach dem Build eingebundene Plugins

1. Kompilieren Sie das Plugin zu JS mit `package.json`
2. Binden Sie es in `./provider-plugins/` ein (Compose ordnet dies `/var/lib/forepath/provider-plugins` zu) und/oder setzen Sie `DYNAMIC_PROVIDER_PLUGIN_INSTALL`
3. Setzen Sie `DYNAMIC_PROVIDER_PLUGIN_PATH=/var/lib/forepath/provider-plugins`
4. Setzen Sie `DYNAMIC_*` auf den Paketnamen oder ein `file:`-Verzeichnis
5. Starten Sie den Container neu

Ist der Plugin-Pfad gesetzt, führt der Start vor `main.js` das Skript `install-provider-plugins.js` aus. Schlägt die Installation fehl, startet der Container nicht.

## Verhalten bei Startfehlern

| Kritikalität der Registry | `DYNAMIC_PROVIDERS_FAIL_FAST` | Bei Ladefehler                          |
| ------------------------- | ----------------------------- | --------------------------------------- |
| optional                  | beliebig                      | Protokollieren und Eintrag überspringen |
| kritisch                  | nicht gesetzt / `false`       | Protokollieren und Eintrag überspringen |
| kritisch                  | `true`                        | Start abbrechen                         |

## Sicherheit

- Der Paket-`name` in indizierten `package.json`-Dateien muss ein erlaubtes Präfix verwenden (`@forepath/`, `@decabill/`)
- `file:`-Pfade werden nur unterhalb von `DYNAMIC_PROVIDER_PLUGIN_PATH` aufgelöst; Pfade, die aus dem Stammverzeichnis herausführen, werden abgelehnt
- Installationen aus privaten Registries erfordern eine vom Betreiber bereitgestellte `.npmrc` oder eingebundene Tokens
- Plugin-HTTP läuft mit den Rechten des Worker- bzw. API-Prozesses (gleiche `DYNAMIC_*`-Vertrauensgrenze)
- Controller-Pfade von Contributors stehen auf einer Erlaubnisliste; Plugins können `/invoices` oder `/admin/billing` nicht belegen
- Der globale `TenantUserGuard` gilt weiterhin; Plugin-Controller müssen `@RequireScopes` verwenden und für jede Route angeben, wer sie aufrufen darf

## Beispiel für Docker Compose

```yaml
environment:
  DYNAMIC_PROVIDER_PLUGIN_PATH: /var/lib/forepath/provider-plugins
  DYNAMIC_PROVIDER_PLUGIN_INSTALL: ${DYNAMIC_PROVIDER_PLUGIN_INSTALL:-}
  DYNAMIC_PROVIDERS_FAIL_FAST: 'true'
volumes:
  - ./provider-plugins:/var/lib/forepath/provider-plugins
```

Siehe [Docker-Bereitstellung](../deployment/docker-deployment.md).

## Weiterführende Dokumentation

- **[Zahlungsabwicklung](./payment-processing.md)** Eingebauter Zahlungsanbieter Stripe
- **[Postversand](./postal-delivery.md)** und **[Mahnwesen und Inkasso](./dunning.md)** Postdienstleister und Inkasso-Provider
- **[DNS](./dns-manager.md)** DNS-Zonen und der eingebaute Cloudflare-Provider
- **[Servicetypen und Tarife](./service-types-and-plans.md)** Nutzung der Provider-Registry
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)** Referenz zu `DYNAMIC_*`
- **[Backend Billing Manager](../applications/backend-billing-manager.md)** Compose und Umgebungsvariablen

---

_Implementierung: `@forepath/shared/backend/util-dynamic-provider-registry`._
