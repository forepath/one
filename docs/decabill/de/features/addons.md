<!-- nav: Add-ons -->

# Add-ons

Modulare Erweiterungen pro Mandant, die sich Tarifen zuordnen lassen, deren Bereitstellungs-Provider Add-ons unterstützt (`supportsAddons: true`).

## Übersicht

Add-ons werden ähnlich verwaltet wie [CloudInit-Konfigurationen](./cloud-init-configs.md): ein gemeinsamer Katalog mit CRUD, aus dem Sie in Tarifen unter **Vom Kunden wählbare Optionen** auswählen. Kunden wählen erlaubte Add-ons im Assistenten **Tarif bestellen** (Schritt 1). Konfigurationsfelder der Add-ons erscheinen im Schritt „Konfiguration“. Preise, Rechnungen, Bereitstellung und Rückbau berücksichtigen die ausgewählten Add-ons.

## Freigabe durch den Provider (`supportsAddons`)

Manchen künftigen Providern fehlen möglicherweise die nötigen Einstiegspunkte (Modul-Lebenszyklus oder Anhängen an das Cloud-init-Skript). Die Fähigkeit wird in den Provider-Metadaten deklariert:

| Provider                                                    | Standard                                        |
| ----------------------------------------------------------- | ----------------------------------------------- |
| Hetzner / DigitalOcean (integriert)                         | `supportsAddons: true`                          |
| Dynamische Plugins über `DYNAMIC_BILLING_PROVIDER_METADATA` | **`false`, wenn nicht angegeben** (Fail-closed) |

Ist `supportsAddons` für den Servicetyp-Provider eines Tarifs `false`, gilt:

- Anlegen und Ändern von Tarifen lehnt nicht leere `allowedAddonIds` ab
- `GET /service-plans/{id}/addons` liefert `[]`
- Anlegen von Bestellungen und Preisvorschau lehnen `addonIds` ab
- Der Tarifeditor für Admins und Schritt 1 von **Tarif bestellen** blenden die Add-on-Oberfläche aus

## Implementierungstypen

| Typ                 | Verhalten                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `module`            | Node-Submodul, geladen über `DYNAMIC_ADDON_MODULES`; muss `provision` / `teardown` implementieren und kann `configFields` sowie optional ein `nestModule` für HTTP deklarieren |
| `cloud_init_script` | Skriptvorlage, die bei der Bereitstellung interpoliert und danach an die primären Cloud-init-User-Data angehängt wird                                                          |

## Konfiguration

Die Add-on-Konfiguration entspricht den [Umgebungsvariablen von CloudInit](./cloud-init-configs.md) (Skript-Add-ons) bzw. den vom Provider deklarierten Feldern (Modul-Add-ons). Secrets verwenden denselben AES-256-GCM-Transformer für JSON-Spalten wie die CloudInit-Standardwerte und die Provider-Standardwerte von Servicetypen.

### Schema (`configSchema.environmentVariables`)

Jedes Feld kann Folgendes festlegen:

- `key` / `label` / optional `description`
- `showInOrderForm`: für Kunden im Schritt „Konfiguration“ von **Tarif bestellen** sichtbar (die Auswahl erfolgt in Schritt 1)
- `useRandomDefault` (+ Länge ≥ 21, optional Sonderzeichen): Der Server erzeugt einen Wert, wenn das Feld nach dem Zusammenführen noch leer ist
- `hasDefault`: berechnet aus statischem Standardwert oder Zufalls-Flag (Werte werden Kunden nie offengelegt)

| Typ                 | Wer die Feldliste verwaltet                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cloud_init_script` | Admins bearbeiten die Zeilen der Umgebungsvariablen auf der Seite **Add-ons**                                                                                                               |
| `module`            | `configFields` des registrierten Moduls; wird beim Anlegen und Ändern in `configSchema` übernommen (Admins bearbeiten die Liste nicht frei). Fehlt das Modul beim Schreiben, wird abgelehnt |

Verschlüsselte `configDefaultValues` speichern statische Standardwerte der Admins (partielle Updates führen zusammen, leere Werte löschen). Listenantworten lassen entschlüsselte Standardwerte weg; GET nach ID liefert sie zum Bearbeiten.

### Auflösungsreihenfolge (beim Anlegen einer Bestellung)

1. Standardwerte der Admins
2. `addonConfigs[addonId]` des Kunden (nur Schlüssel aus der Erlaubnisliste)
3. Zufallswert für `useRandomDefault`
4. Fehler, wenn ein deklarierter Schlüssel dann noch leer ist

Die aufgelöste Zuordnung wird verschlüsselt in `billing_subscription_addons.configSnapshot` gespeichert.

### Einbindung

- **Skripte:** `scriptTemplate` wird mit `{{env.KEY}}` interpoliert (derselbe Helfer wie bei benutzerdefiniertem CloudInit) und anschließend angehängt.
- **Module:** `configSnapshot` wird über `AddonLifecycleContext` an `provision` / `teardown` übergeben.

## Preise

Optionaler `basePrice` (nicht negativ) mit `priceIntervalType` / `priceIntervalValue`. Die Preise werden auf die Abrechnungsperiode des Tarifs (Stunde/Tag/Monat/Jahr) umgerechnet und erscheinen als separate Rechnungspositionen. Null ist zulässig (kostenloses Add-on). Konfigurationswerte beeinflussen den Preis nicht.

`basePrice` ist der EUR-Preis. Andere Währungen verwenden einen expliziten Grundpreis (`prices: [{ currency, amount }]` beim Anlegen bzw. Ändern; ersetzt beim Senden alle bisherigen) oder werden zum EZB-Tageskurs aus `basePrice` abgeleitet. Admin-Antworten enthalten `prices` und `currencyPrices` (effektiver Preis je relevanter Währung, `amount: null` ohne Kurs); Zähler-Überschreibungen von Add-ons haben eigene `prices`. Beim Löschen eines Add-ons werden seine expliziten Preise entfernt. Siehe [Servicetypen und Tarife](./service-types-and-plans.md#preise-in-anderen-währungen).

Wie Tarife kann ein Add-on in einer anderen **Basiswährung** als EUR bepreist werden (`baseCurrency`): `basePrice` wird dann in dieser Währung erfasst (`baseCurrencyBasePrice` in Admin-Antworten), der EUR-`basePrice` wird zum EZB-Kurs des Speichertags abgeleitet, und der erfasste Preis bleibt als expliziter Preis der Basiswährung erhalten.

## Verknüpfung mit Tarifen

Gespeichert in `providerConfigDefaults`:

| Schlüssel           | Bedeutung                                                                           |
| ------------------- | ----------------------------------------------------------------------------------- |
| `allowedAddonIds`   | UUID-Array der vom Kunden wählbaren Katalog-Add-ons                                 |
| `mandatoryAddonIds` | UUID-Teilmenge von `allowedAddonIds`; immer aktiviert (kann nicht abgewählt werden) |

Löschen oder Deaktivieren eines Katalog-Add-ons ist gesperrt, solange aktive Tarife darauf verweisen oder Add-on-Zeilen von Abonnements noch darauf verweisen (einschließlich inaktiver Historie).

`GET /service-plans/{id}/addons` liefert jede Option mit `mandatory: true|false`, damit die Oberfläche von **Tarif bestellen** Pflicht-Add-ons sperren kann.

### Zusammenführen bei der Bestellung

Beim Anlegen einer Bestellung und beim Hinzufügen eines Add-ons während der Laufzeit führt der Server die `addonIds` des Clients mit den `mandatoryAddonIds` des Tarifs zusammen (`mergeOrderAddonIds`): Pflicht-IDs werden unabhängig vom Client-Payload immer zuerst aufgenommen. Clients können ein Pflicht-Add-on nicht weglassen.

Ist der wirksame Provider (aus der Auswahl des Kunden oder der Festlegung im Tarif) mit einem ausgewählten Add-on nicht kompatibel, markiert die Preisvorschau die Zeile mit `invalid: true` und schließt sie aus den Summen aus; beim Anlegen der Bestellung wird dieses Add-on stillschweigend weggelassen. Auch Pflicht-Add-ons, die mit dem gewählten Provider nicht kompatibel sind, werden weggelassen — Betreiber sollten daher keine Tarife konfigurieren, bei denen ein Pflicht-Add-on nur einen Teil der erlaubten Provider unterstützt.

### Automatische Pflicht beim integrierten Stack

Tarife, die mindestens eine **integrierte** Bereitstellungsoption (Docker-Host) anbieten, stellen automatisch sicher, dass das hauseigene Katalog-Add-on **Container Manager** (`key` / `moduleKey`: `container-manager`) sowohl in `allowedAddonIds` als auch in `mandatoryAddonIds` enthalten ist. Tarife, die nur „custom“ anbieten, bleiben unverändert. Siehe [Container Manager](./container-manager.md).

## Hauseigenes Modul: Container Manager

Integriertes hauseigenes Contributor-Modul (`ContainerManagerContributorModule` + UI-Modul zur Kompilierzeit). Es ist in der Registry für Add-on-Module registriert (neben `DYNAMIC_ADDON_MODULES`). Bereitstellung und Rückbau sind reine Bereitschaftsprüfungen ohne Wirkung; die Diagnose läuft per SSH, wenn das Add-on des Abonnements `active` ist. Das Modul deklariert einen Tab in den Servicedetails (`id: container-manager`, Reihenfolge `100`). Code-Module können außerdem ein `nestModule` exportieren, um HTTP bereitzustellen. Details: [Container Manager](./container-manager.md).

## Bestellung und Lebenszyklus

1. Der Kunde wählt Add-ons → `addonIds` + optional `addonConfigs`
2. Zeilen werden als `pending` mit Preis- und Namens-Snapshots sowie aufgelöstem `configSnapshot` angelegt
3. Nach erfolgreicher Server-Bereitstellung → interpolierte Skripte sind bereits in den User-Data; Modul-`provision` → `active` + `addon.activated`
4. Beim Rückbau des Abonnements → Modul-`teardown` → `inactive` + `addon.deactivated`
5. Fehler erzeugen `addon.provision_failed` / `addon.teardown_failed` (Webhook + E-Mail)

### Änderungen während der Laufzeit

Add-ons lassen sich auch zu einem laufenden Abonnement hinzufügen oder daraus entfernen:

- **Hinzufügen:** Für jedes Add-on, das noch nicht ausstehend oder aktiv ist, wird eine Zeile `pending` angelegt; danach läuft das Modul-`provision`, oder die interpolierte `scriptTemplate` wird per SSH ausgeführt (`root`, Port 22, SSH-Schlüssel der Position). Exit-Code `0` aktiviert die Zeile; jeder andere Wert lässt sie fehlschlagen und bricht den Batch ab.
- **Entfernen:** Die Zeile wechselt zu `tearing_down`; danach läuft das Modul-`teardown`, oder die interpolierte `deprovisionScriptTemplate` wird per SSH ausgeführt. **Leere bzw. auf null gesetzte `deprovisionScriptTemplate` = reine Statusänderung** (kein Rückgängigmachen per SSH): Die Zeile wird trotzdem `inactive`, und `configSnapshot` wird geleert. Betreiber, die eine Bereinigung auf dem Remote-Host benötigen, müssen ein Umkehrskript bereitstellen.
- **Rückbau des Abonnements:** Eine konfigurierte `deprovisionScriptTemplate` läuft auch, bevor der Server gelöscht wird, und wird übersprungen, wenn die Position keinen SSH-Schlüssel oder keine erreichbare öffentliche IP hat.

Benachrichtigungen an Kunden enthalten allgemeine Meldungen; Skriptausgaben, Konfigurationswerte und Schlüssel werden nie protokolliert oder veröffentlicht.

| Variable                               | Standard | Zweck                                                 |
| -------------------------------------- | -------- | ----------------------------------------------------- |
| `BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS` | `120000` | Harte Abbruchgrenze für ein Remote-Add-on-Skript (ms) |

Betriebs-Checkliste für das Entfernen von Add-ons während der Laufzeit und zugehörige Umgebungsvariablen: [Konfigurationsänderung von Abonnements → Betrieb](./subscription-config-change.md#betrieb).

## Admin-API

| Methode         | Pfad                            | Zweck                                    |
| --------------- | ------------------------------- | ---------------------------------------- |
| GET/POST        | `/addons`                       | Auflisten / anlegen                      |
| GET/POST/DELETE | `/addons/{id}`                  | Abrufen / ändern / löschen               |
| GET/POST        | `/addons/{id}/meters`           | Nutzungszähler auflisten / zuordnen      |
| POST/DELETE     | `/addons/{id}/meters/{meterId}` | Überschreibung ändern / Zuordnung lösen  |
| GET             | `/addons/modules`               | Registrierte Module + deklarierte Zähler |

Add-on-Antworten enthalten die zugeordneten Zähler (optional mit abweichendem Stückpreis und abweichender Inklusivnutzung). Modul-Add-ons synchronisieren beim Anlegen und Ändern ihre deklarierten Zähler als erforderlich (`source=module`); erforderliche Zähler lassen sich nicht lösen. Siehe [Nutzungszähler](./usage-meters.md).

## Kunden-API

| Methode | Pfad                         | Zweck                                                                                                                              |
| ------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| GET     | `/service-plans/{id}/addons` | Bestellbare Add-ons (einschließlich `orderFields`; keine geheimen Werte). Optional filtert `?provider=` nach Kompatibilität.       |
| POST    | `/pricing/preview`           | `addonIds` für Live-Summen mitsenden; inkompatible Add-ons liefern `addonLines[].invalid` und werden aus den Summen ausgeschlossen |
| POST    | `/subscriptions`             | `addonIds` + optional `addonConfigs` mitsenden; inkompatible Add-ons lässt der Server weg                                          |

## Benachrichtigungen

Zu den Ereignissen `addon.*`, einschließlich `addon.collection_failed` (nur Webhook), siehe [Webhooks](./webhooks.md) und [E-Mail-Benachrichtigungen](./email-notifications.md).

## Weiterführende Dokumentation

- [Container Manager](./container-manager.md) Add-on zur Diagnose von Docker-Hosts und Service-Tab
- [Servicedetails](./service-details.md) Tabs und Erweiterungs-Registry
- [Dynamische Provider-Plugins](./dynamic-provider-plugins.md) `DYNAMIC_ADDON_MODULES` und `configFields`
- [CloudInit-Konfigurationen](./cloud-init-configs.md) Muster für Umgebungsvariablen und zufällige Standardwerte
- [Servicetypen und Tarife](./service-types-and-plans.md) Zuordnung von Add-ons zu Tarifen im Katalog
- [Abonnements](./subscriptions.md) Lebenszyklus von Add-ons bei Abonnementbestellungen
- [Nutzungszähler](./usage-meters.md) Zählerzuordnungen bei Add-ons und abgegrenzte Nutzungsabrechnung
