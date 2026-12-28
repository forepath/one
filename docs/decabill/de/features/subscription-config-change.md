<!-- nav: Konfigurationsänderung -->

# Konfigurationsänderung eines Abonnements (Up-/Downgrade)

Kunden können die **Konfiguration eines aktiven Tarifs** ändern, ohne den Tarif oder das Produkt zu wechseln. Unterstützte Änderungen:

- **Servertyp** direkt hoch- oder herabstufen (sofern der Provider diese Richtung unterstützt)
- Add-ons im laufenden Abonnement **hinzufügen** oder **entfernen**

Änderungen von Standort / Region, ein Wechsel des Betriebssystem-Images sowie Tarif- oder Produktwechsel sind nicht Teil dieser Funktion (das bei der Bestellung gewählte Image bleibt; siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md)).

## Voraussetzungen

Nur Abonnements mit `status === active` können eine Konfigurationsänderung starten. Blockiert sind:

- `pending_cancel`, `pending_withdrawal`, `pending_backorder`, `canceled`
- eine weitere laufende `pending_config_change`
- ein [gesperrter](./service-details.md#sperrung) Dienst im Abonnement (403 für Kunden)
- die Bestellsperre des Mandanten aus dem Mahnwesen gilt für den Kunden (`DUNNING_ORDER_BLOCK_THRESHOLD`, 403; siehe [Mahnwesen und Inkasso](./dunning.md#bestellsperre-und-service-sperre))

Das Abonnement wechselt in den Status `pending_config_change`, während der asynchrone Worker die Anfrage umsetzt, und kehrt danach zu `active` zurück (bei Erfolg wie bei Fehlschlag).

## Provider-Fähigkeiten

Bereitstellungs-Provider deklarieren zwei Flags, die im Zweifel sperren (fail closed):

| Flag                          | Bedeutung                                        |
| ----------------------------- | ------------------------------------------------ |
| `supportsServerTypeUpgrade`   | Direkte Größenänderung auf einen teureren Typ    |
| `supportsServerTypeDowngrade` | Direkte Größenänderung auf einen günstigeren Typ |

Alle eingebauten Provider setzen beide auf `true`, außer Vultr und dataforest, deren Server sich nur vergrößern lassen. Angeboten werden die Servertypen der Region des Services (`region` in der Antwort zur Berechtigung). Dynamische Plugins müssen sich ausdrücklich dafür entscheiden. Servertyp-Wechsel zum gleichen Preis („lateral“) werden **abgelehnt**, da es keine Regel für laterale Wechsel gibt.

Servertyp-Wechsel nutzen die Resize-APIs des Providers (die VM wird nie neu erstellt oder gelöscht). Ein Standort wird auf diesem Weg nie akzeptiert.

## Add-ons

Das Hinzufügen und Entfernen während der Laufzeit nutzt denselben Katalog wie Add-ons bei der Bestellung. Siehe [Add-ons](./addons.md).

- Die **Konfiguration** bestehender aktiver Add-ons **lässt sich** in diesem Ablauf **nicht bearbeiten**
- Beim Entfernen eines Add-ons wird sein `configSnapshot` geleert (Secrets werden gelöscht)
- Wird es später erneut hinzugefügt, entsteht eine neue Zeile mit frischer Konfiguration
- Beim Entfernen von Skript-Add-ons läuft optional `deprovisionScriptTemplate` über SSH; eine leere Vorlage ändert nur den Status
- Angeboten werden nur Add-ons, die zum Betriebssystem-Image des Servers passen: Die Antwort zur Berechtigung enthält `currentOsImage`, und `availableAddonIds` lässt Add-ons weg, deren `compatibleOsImages` nicht dazu passen. Das Hinzufügen eines solchen Add-ons wird mit `400` und dem Code `CONFIG_CHANGE_ADDON_INVALID` abgelehnt. Abonnements ohne gespeichertes Image werden nicht gefiltert.

### Unter-Add-ons

[Unter-Add-ons](./addons.md#unter-add-ons) folgen ihrem übergeordneten Add-on:

- **Hinzufügen:** Pflicht-Unter-Add-ons jedes hinzugefügten Add-ons (auch verschachtelte) werden in derselben Änderung hinzugefügt, übergeordnetes Add-on vor dem Unter-Add-on, und gelten als implizit erlaubt, auch wenn der Tarif sie nicht aufführt. Bereits aktive Unter-Add-ons werden übersprungen. Optionale Unter-Add-ons kommen nicht automatisch hinzu; sie werden über `addAddonIds` angefragt (der Tarif muss sie erlauben).
- **Entfernen:** Beim Entfernen eines Add-ons werden auch seine Pflicht-Unter-Add-ons (auch verschachtelte) entfernt, sofern weder der Tarif (`mandatoryAddonIds`) noch die Bereitstellungsoption des Abonnements noch ein weiterhin aktives Add-on sie benötigt.
- **Benötigte Add-ons:** Das Entfernen eines noch benötigten Add-ons (Pflicht im Tarif, Pflicht-Unter-Add-on der Bereitstellungsoption oder eines weiterhin aktiven Add-ons) wird mit `400` und dem Code `CONFIG_CHANGE_ADDON_REQUIRED` abgelehnt.

Die Antwort zur Berechtigung enthält `provisioningChildAddons` (`{ addonId, mandatory }`), also die Unter-Add-ons der Skript oder des integrierten Stacks des Abonnements, damit die Oberfläche die verpflichtenden sperren kann.

### Modulabhängigkeiten und Laufzeit-Guards

Code-Module können [benötigte Module und Laufzeit-Guards](./addons.md#modulabhängigkeiten-und-laufzeit-guards) deklarieren. Bei einer Konfigurationsänderung gilt:

- **Hinzufügen:** Mit einem Modul-Add-on kommen auch die von ihm deklarierten benötigten Module hinzu (Abhängigkeits-Verknüpfungen, auch verschachtelt), benötigte Module zuerst; sie gelten als implizit erlaubt, auch wenn der Tarif sie nicht aufführt. Ein benötigtes Modul, das auf dem Service bereits aktiv ist (auch über ein anderes Katalog-Add-on desselben Moduls), wird nicht ein zweites Mal hinzugefügt.
- **Entfernen:** Abhängigkeits-Verknüpfungen kaskadieren nie. Wird ein abhängiges Add-on entfernt (z. B. Interconnect), bleiben seine benötigten Module (z. B. Network Manager) bestehen. Das Entfernen eines benötigten Moduls, während ein davon abhängiges Modul aktiv bleibt, wird mit `400` und dem Code `CONFIG_CHANGE_ADDON_REQUIRED` abgelehnt, die Meldung nennt das abhängige Modul; stattdessen beide in derselben Änderung entfernen.
- **Modul-Guards:** `guards.canActivate` / `guards.canDeactivate` des Moduls laufen auf dem Zustand nach der Änderung (erst Entfernungen, dann Hinzufügungen), einmal beim Annehmen der Anfrage (`phase: 'config-change'`) und erneut im Worker direkt vor dem jeweiligen Schritt (`phase: 'execution'`). Eine Ablehnung, ein Fehler oder ein Guard, der länger als 5 Sekunden braucht, lehnt die Änderung mit `400` und dem Code `ADDON_GUARD_REFUSED` ab; `message` enthält die Meldung des Moduls, ein Modul-Code im gültigen Slug-Format wird als `guardCode` zurückgegeben. Ein abhängiges Add-on, dessen benötigtes Modul im Endzustand fehlt, wird ebenfalls mit `ADDON_GUARD_REFUSED` abgelehnt.

Die Antwort zur Berechtigung enthält `lockedAddons` (`[{ addonId, code, reason }]`): aktive Modul-Add-ons, die sich nicht allein entfernen lassen, weil ein aktiv bleibendes Modul sie benötigt (`CONFIG_CHANGE_ADDON_REQUIRED`) oder ihr Modul-Guard das Entfernen ablehnt (`ADDON_GUARD_REFUSED`). Für Abonnements, die nicht `active` sind, ist die Liste leer. Die Konsole zeigt diese Add-ons gesperrt mit der Begründung an.

## UI

Das Modal **Upgrade oder Downgrade** in der Billing Console (Zeilenaktion **Tarif ändern**) ist wie der Assistent „Tarif bestellen“ aufgebaut: bedingte Schritte (Servertyp, Add-ons, Zusammenfassung) mit einem Live-Preisbereich und einem Abrechnungshinweis. Die Beträge in der Vorschau sind **unverbindlich**; beim Absenden berechnet der Server sie neu.

## API

| Methode | Pfad                                            | Scope                 | Zweck                                                                                           |
| ------- | ----------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------- |
| GET     | `/subscriptions/{id}/config-change/eligibility` | `subscriptions:read`  | Fähigkeiten, aktueller Typ, aktive Add-ons, Unter-Add-ons der Bereitstellung, gesperrte Add-ons |
| POST    | `/subscriptions/{id}/config-change/preview`     | `subscriptions:read`  | Unverbindliche Differenz + Hinweis                                                              |
| POST    | `/subscriptions/{id}/config-change`             | `subscriptions:write` | Absicht annehmen (synchroner Marker + Queue)                                                    |

Der Request-Body kann `serverType`, `addAddonIds`, `removeAddonIds` und `addonConfigs` (nur für neu hinzugefügte Add-ons) enthalten. Validierungsfehler liefern Nest-`400` mit `{ message, code }` (stabile Codes wie `CONFIG_CHANGE_NOT_ELIGIBLE`, `CONFIG_CHANGE_SERVER_TYPE_LATERAL_UNSUPPORTED`, `CONFIG_CHANGE_ADDON_REQUIRED`, `ADDON_GUARD_REFUSED`).

## Asynchrone Verarbeitung

1. Die synchrone API schreibt den verschlüsselten `requestedPayload`, setzt das Abonnement auf `pending_config_change` und sendet `subscription.config_change_requested`
2. Der BullMQ-Koordinator (`CONFIG_CHANGE_SCHEDULER_INTERVAL`, Standard 30s) stellt Einzel-Jobs in die Queue
3. Worker: Übernahme per CAS → Größenänderung → Add-ons entfernen → Add-ons hinzufügen → einmalige Abrechnung → abschließen
4. Jeder erfolgreiche Schritt schreibt die operativen Snapshots sofort fest und vermerkt `appliedSteps`
5. Die einmalige Abrechnung läuft **nur**, wenn jeder angeforderte Schritt erfolgreich war
6. Fehler setzen die Änderung auf `failed`, versetzen das Abonnement zurück in `active` und senden `subscription.config_change_failed`; es gibt kein Rollback der Infrastruktur und keine einmalige Abrechnung

Hängende `processing`-Zeilen werden nach `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` (Standard 15m) einmal zurückgeholt; ein zweiter Timeout lässt die Änderung fehlschlagen. Fehlgeschlagene Zeilen sind endgültig; Kunden müssen auf Basis des aktuell festgeschriebenen Zustands eine **neue** Anfrage stellen.

## Abrechnung

| Modus                                                                                      | Verhalten                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Laufende Periode **noch nicht in Rechnung gestellt** (bei nachträglicher Abrechnung immer) | Die Periode wird später zum neuen Preis berechnet. Eine offene Position korrigiert die genutzte Zeit um `-delta × genutzter Anteil` (`config_change_credit` oder `config_change_charge`), auch für frühere Perioden, die noch auf ihre Rechnung warten. Im Ergebnis gilt `old×elapsed + new×remaining`.                                                                                                                              |
| Laufende Periode bereits in Rechnung gestellt (Abrechnung im Voraus)                       | Verbleibender Anteil der Differenz: offene Position als Belastung oder Teilgutschrift (`reason: config_change`) zur Rechnung, mit der die Periodengebühr abgerechnet wurde (einschließlich Sammelrechnungen, die über die offene Position `invoice_ref_id` einem anderen Abonnement zugeordnet sind). PDF/E-Rechnung; DATEV beim nächsten Export. Verbleibende offene **Anpassungs**-Positionen allein lösen diesen Zweig nicht aus. |
| Absoluter Bruttobetrag &lt; 0,01 €                                                         | `billingOutcome: none` (nur Audit)                                                                                                                                                                                                                                                                                                                                                                                                   |

Rundung und Steuer folgen dem `TaxCalculationService` (kaufmännisch auf 2 Nachkommastellen; Netto → Steuer → Brutto). Aktive Aktionen bleiben bestehen: Die Korrektur wird um den Rabatt gekürzt, den auch die Periode selbst erhält (Prozente, kostenlose Tage, kostenlose Zeiträume). Für eine erlassene Periode wird also weder etwas nachberechnet noch gutgeschrieben. Eine Aktion, die nur einen Teil der korrigierten Perioden abdeckt, mindert nur deren Anteil. Der Beginn der Abrechnungsperiode verschiebt sich durch eine Änderung nicht.

Alle Beträge lauten auf die **Währung des Abonnements** (Vorschau `amounts.currency`, der Snapshot des Hinweises und die offenen Anpassungspositionen; EUR für EUR-Abonnements unabhängig von `BILLING_DEFAULT_CURRENCY`). Abonnements in anderen Währungen bepreisen den neuen Servertyp zu ihrem eingefrorenen Kurs (siehe [Währung des Abonnements](./subscriptions.md#währung-des-abonnements)) und hinzugefügte Add-ons auf derselben eingefrorenen Grundlage (expliziter Add-on-Preis, sonst EUR-Preis × eingefrorener Kurs des Abonnements bzw. der beim Absenden für die Änderung eingefrorene Kurs, wenn die Grundlage keinen hat; Vorschau und Provisioning verwenden exakt denselben Kurs). Beträge werden auf die kleinste Einheit der Währung gerundet, und die Untergrenze für eine „lohnende“ Abrechnung ist eine Einheit ihrer kleinsten Münze.

Die Verrechnung erfolgt über das gemeinsame `SubscriptionConfigChangeBillingService.applySettlement` (das auch die [automatische tägliche Preisneuberechnung](./automatic-price-recalculation.md) mit `price_recalc_*`-Quellverweisen und Gutschriftsgrund nutzt). Ob die Periode in Rechnung gestellt ist, entscheidet ihre eigene Belastung (`findChargedUntil`, `hasBilledPeriodCharge`), nicht „irgendeine offene Position“.

**Maßgeblich für wiederkehrende Abrechnung:** Sobald ein Schritt in die Item-/Add-on-Snapshots festgeschrieben ist, verwenden nachfolgende Periodengebühren diese festgeschriebenen Preise, **auch wenn** die Zeile der Konfigurationsänderung mit `failed` endet.

## Benachrichtigungen

| Event                                  | Zeitpunkt                        |
| -------------------------------------- | -------------------------------- |
| `subscription.config_change_requested` | Absicht angenommen               |
| `subscription.config_changed`          | Worker erfolgreich abgeschlossen |
| `subscription.config_change_failed`    | Worker fehlgeschlagen            |

Die verschachtelten Lebenszyklus-Events der Add-ons (`addon.activated`, `addon.deactivated`, `addon.*_failed`) und `invoice.partial_credit_issued` werden wiederverwendet. Payloads enthalten nie Secrets, interpolierte Skripte oder entschlüsselte Konfiguration.

## Sicherheit

- PAT: verwendet `subscriptions:read` / `subscriptions:write`
- Verschlüsselte Speicherung: `requestedPayload` und `configSnapshot` der Add-ons über AES-256-GCM-JSON-Transformer
- Logs / Webhooks / E-Mails / DTOs: keine Konfigurations-Secrets, Zugangsdaten oder entschlüsselten Payloads

## Betrieb

### Stellschrauben per Umgebungsvariable

Anpassen auf **Scheduler** und **Worker** (dieselbe Umgebung wie die API). Vollständige Tabelle: [Umgebungskonfiguration](../deployment/environment-configuration.md).

| Variable                              | Standard | Zweck                                                                                                          |
| ------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| `CONFIG_CHANGE_SCHEDULER_INTERVAL`    | `30000`  | Abfrageintervall des Koordinators (ms) für ausstehende / hängende Konfigurationsänderungen                     |
| `CONFIG_CHANGE_SCHEDULER_BATCH_SIZE`  | `100`    | Maximale Anzahl ausstehender und zurückzuholender Kandidaten pro Koordinator-Durchlauf                         |
| `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` | `900000` | Schwelle zum Zurückholen hängender `processing`-Zeilen (15m); ein zweiter Timeout lässt die Zeile fehlschlagen |

Zugehöriger SSH-Timeout für Add-ons (Skript-Bereitstellung/-Rückbau während der Laufzeit): `BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS` (Standard `120000`). Siehe [Add-ons](./addons.md).

Job-Namen: `subscription-config-change.coordinator` / `subscription-config-change.unit`, siehe [Hintergrund-Jobs](../deployment/background-jobs.md).

### Leeres Rückbau-Skript = nur Status

Lassen Sie bei `script`-Add-ons `deprovisionScriptTemplate` leer (oder nicht gesetzt), wenn beim Entfernen während der Laufzeit **kein** entferntes Rückgängigmachen laufen soll. Der Worker setzt das Abonnement-Add-on trotzdem auf `inactive` und leert `configSnapshot`. Module verwenden immer `teardown`, sofern vorhanden.

Betreiber, die eine echte Bereinigung auf dem Zielsystem benötigen, müssen ein Umkehrskript (oder einen Modul-Rückbau) hinterlegen, bevor sie das Entfernen während der Laufzeit in Produktion anbieten.

### Dynamische Provider und Resize-Flags

Die eingebauten Provider setzen beide Resize-Flags (Vultr und dataforest nur das für Upgrades). Die Metadaten **dynamischer** Billing-Provider müssen `supportsServerTypeUpgrade` und/oder `supportsServerTypeDowngrade` explizit setzen, wenn eine direkte Größenänderung unterstützt wird. Fehlende Flags gelten als `false` (fail closed). Ohne sie können Kunden bei diesem Provider den Servertyp nicht ändern, selbst wenn `changeServerType` im Code existiert. Siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md).

### Was Betreiber nach einem Fehlschlag erwarten sollten

- Teile der Infrastruktur können bereits festgeschrieben sein (Größenänderung und/oder einige Add-ons); die einmalige Abrechnung lief nicht
- Die wiederkehrende Abrechnung folgt den festgeschriebenen Snapshots
- Fehlgeschlagene Änderungszeilen sind endgültig; der Kunde muss eine **neue** Anfrage stellen
- Es gibt kein automatisches Rollback der Infrastruktur

## Weiterführende Dokumentation

- [Abonnements](./subscriptions.md) Grundmodell und Lebenszyklus von Abonnements
- [Add-ons](./addons.md) Add-on-Änderungen als Teil von Konfigurationsänderungen
- [Webhooks](./webhooks.md) Events zu Konfigurations- und Preisänderungen
- [E-Mail-Benachrichtigungen](./email-notifications.md) Gebündelte E-Mails zu Preisänderungen
- [Vorauszahlung und jährliches Intervall](./advance-billing-and-yearly-interval.md) Zusammenspiel mit der Verrechnung bei Vorabrechnung
- [Dynamische Provider-Plugins](./dynamic-provider-plugins.md) Provider-gestützte Tarifoptionen
- [Umgebungskonfiguration](../deployment/environment-configuration.md) Zugehörige Umgebungsvariablen der Abrechnung
- [Betriebshandbuch](../deployment/operator-runbook.md) Laufender Betrieb der Abrechnungs-Jobs
