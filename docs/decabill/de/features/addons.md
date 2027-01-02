<!-- nav: Add-ons -->

# Add-ons

Modulare Erweiterungen pro Mandant, die sich Tarifen zuordnen lassen, deren Bereitstellungs-Provider Add-ons unterstützt (`supportsAddons: true`).

## Übersicht

Add-ons werden ähnlich verwaltet wie [Skripte](./scripts.md): ein gemeinsamer Katalog mit CRUD, aus dem Sie in Tarifen unter **Vom Kunden wählbare Optionen** auswählen. Kunden wählen erlaubte Add-ons im Assistenten **Tarif bestellen** (Schritt 1). Konfigurationsfelder der Add-ons erscheinen im Schritt „Konfiguration“. Preise, Rechnungen, Bereitstellung und Rückbau berücksichtigen die ausgewählten Add-ons.

## Freigabe durch den Provider (`supportsAddons`)

Manchen künftigen Providern fehlen möglicherweise die nötigen Einstiegspunkte (Modul-Lebenszyklus oder Anhängen an das Cloud-init-Skript). Die Fähigkeit wird in den Provider-Metadaten deklariert:

| Provider                                                    | Standard                                        |
| ----------------------------------------------------------- | ----------------------------------------------- |
| Alle eingebauten Cloud-Provider                             | `supportsAddons: true`                          |
| Dynamische Plugins über `DYNAMIC_BILLING_PROVIDER_METADATA` | **`false`, wenn nicht angegeben** (Fail-closed) |

Ist `supportsAddons` für den Servicetyp-Provider eines Tarifs `false`, gilt:

- Anlegen und Ändern von Tarifen lehnt nicht leere `allowedAddonIds` ab
- `GET /service-plans/{id}/addons` liefert `[]`
- Anlegen von Bestellungen und Preisvorschau lehnen `addonIds` ab
- Der Tarifeditor für Admins und Schritt 1 von **Tarif bestellen** blenden die Add-on-Oberfläche aus

## Freigabe nach Betriebssystem (`compatibleOsImages`)

Add-on-Skripte laufen auf dem Server des Kunden. Deshalb deklariert jedes Katalog-Add-on in `compatibleOsImages`, auf welchen Betriebssystem-Images es funktioniert (exakte IDs wie `ubuntu-26.04`, Globs wie `ubuntu-*` oder Versionsvergleiche wie `ubuntu>=24.04`; leer = jedes Image). Die Liste wird mit `POST /addons` und `POST /addons/{id}` gesendet und in den Add-on-Antworten sowie in `GET /service-plans/{id}/addons` (`PlanAddonOption.compatibleOsImages`) geliefert.

- Bei der Bestellung werden die wählbaren Images auf diejenigen eingeschränkt, die zu **jedem** Add-on der Bestellung passen (angefragte, Pflicht-Add-ons des Tarifs und mitgezogene Unter-Add-ons). Anders als bei der Freigabe durch den Provider wird eine inkompatible Kombination aus Add-on und Image **nicht** stillschweigend weggelassen: Die Bestellung wird mit 400 abgelehnt (`No operating system image is compatible with the selected add-ons: <names>` bzw. `The selected add-ons are not compatible with <image>: <names>`). Die Preisvorschau ist nicht betroffen.
- Beim Speichern eines Tarifs müssen die Pflicht-Add-ons für jede Bereitstellungsoption mindestens ein Image übrig lassen (sonst 400); das Einschränken der Liste eines Add-ons wird mit 400 abgelehnt, wenn ein aktiver Tarif danach kein nutzbares Image mehr hätte.
- Bei einer [Konfigurationsänderung](./subscription-config-change.md#add-ons) werden nur Add-ons angeboten, die zum Image des Servers passen; das Hinzufügen eines anderen schlägt mit `CONFIG_CHANGE_ADDON_INVALID` fehl.

Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

## Implementierungstypen

| Typ      | Verhalten                                                                                                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module` | Node-Submodul, geladen über `DYNAMIC_ADDON_MODULES`; muss `provision` / `teardown` implementieren und kann `configFields` sowie optional ein `nestModule` für HTTP deklarieren                      |
| `script` | Skriptvorlage, die bei der Bereitstellung interpoliert und danach an die primären Cloud-init-User-Data angehängt wird; ein optionales Metrikskript liefert [Service-Metriken](./service-metrics.md) |

## Konfiguration

Die Add-on-Konfiguration entspricht den [Umgebungsvariablen von script](./scripts.md) (Skript-Add-ons) bzw. den vom Provider deklarierten Feldern (Modul-Add-ons). Secrets verwenden denselben AES-256-GCM-Transformer für JSON-Spalten wie die script-Standardwerte und die Provider-Standardwerte von Servicetypen.

### Schema (`configSchema.environmentVariables`)

Jedes Feld kann Folgendes festlegen:

- `key` / `label` / optional `description`
- `showInOrderForm`: für Kunden im Schritt „Konfiguration“ von **Tarif bestellen** sichtbar (die Auswahl erfolgt in Schritt 1). Kunden können nur angezeigte Felder setzen; andere Schlüssel lehnt die API ab
- `options` (nur eingebaute Module): feste Auswahl, als Auswahlliste angezeigt; andere Werte werden abgelehnt
- `useRandomDefault` (+ Länge ≥ 21, optional Sonderzeichen): Der Server erzeugt einen Wert, wenn das Feld nach dem Zusammenführen noch leer ist
- `hasDefault`: berechnet aus statischem Standardwert oder Zufalls-Flag (Werte werden Kunden nie offengelegt)

| Typ      | Wer die Feldliste verwaltet                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `script` | Admins bearbeiten die Zeilen der Umgebungsvariablen auf der Seite **Add-ons**                                                                                                               |
| `module` | `configFields` des registrierten Moduls; wird beim Anlegen und Ändern in `configSchema` übernommen (Admins bearbeiten die Liste nicht frei). Fehlt das Modul beim Schreiben, wird abgelehnt |

Verschlüsselte `configDefaultValues` speichern statische Standardwerte der Admins (partielle Updates führen zusammen, leere Werte löschen). Listenantworten lassen entschlüsselte Standardwerte weg; GET nach ID liefert sie zum Bearbeiten.

### Auflösungsreihenfolge (beim Anlegen einer Bestellung)

1. Standardwerte der Admins
2. `addonConfigs[addonId]` des Kunden (nur Schlüssel aus der Erlaubnisliste)
3. Zufallswert für `useRandomDefault`
4. Fehler, wenn ein deklarierter Schlüssel dann noch leer ist

Die aufgelöste Zuordnung wird verschlüsselt in `billing_subscription_addons.configSnapshot` gespeichert.

### Einbindung

- **Skripte:** `scriptTemplate` wird mit `{{env.KEY}}` interpoliert (derselbe Helfer wie bei benutzerdefiniertem script) und anschließend angehängt.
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

Löschen oder Deaktivieren eines Katalog-Add-ons ist gesperrt, solange aktive Tarife darauf verweisen, Add-on-Zeilen von Abonnements noch darauf verweisen (einschließlich inaktiver Historie) oder es Unter-Add-on eines anderen Add-ons, einer Skript oder eines integrierten Stacks ist (siehe [Unter-Add-ons](#unter-add-ons)).

`GET /service-plans/{id}/addons` liefert jede Option mit `mandatory: true|false`, damit die Oberfläche von **Tarif bestellen** Pflicht-Add-ons sperren kann, sowie mit ihren wirksamen `childAddons` (`{ addonId, mandatory }`). Auch Pflicht-Unter-Add-ons der erlaubten Add-ons und der Bereitstellungsoptionen des Tarifs werden aufgeführt; Einträge, die der Tarif selbst nicht erlaubt, tragen `onlyAsChild: true` und sind nur zusammen mit ihrem übergeordneten Element bestellbar.

Beim Speichern eines Tarifs werden die Pflicht-Unter-Add-ons (auch verschachtelte) aller erlaubten Add-ons und aller Bereitstellungsoptionen in `allowedAddonIds` aufgenommen, damit die üblichen Tarifprüfungen (Add-on-Unterstützung des Providers, Kompatibilität, Einmal-Tarife) auch für sie greifen.

### Zusammenführen bei der Bestellung

Beim Anlegen einer Bestellung und in der Preisvorschau erweitert der Server die `addonIds` des Clients maßgeblich selbst: Ausgangspunkte sind die Pflicht-Unter-Add-ons der gewählten Bereitstellungsoption, die `mandatoryAddonIds` des Tarifs und die angefragten Add-ons, und auf jeden Ausgangspunkt folgen seine Unter-Add-ons (übergeordnetes Element vor dem Unter-Add-on). Pflicht-IDs werden unabhängig vom Client-Payload immer aufgenommen; Clients können weder ein Pflicht-Add-on noch ein Pflicht-Unter-Add-on weglassen. Beim Hinzufügen eines Add-ons während der Laufzeit gelten dieselben Regeln (siehe [Konfigurationsänderung von Abonnements](./subscription-config-change.md#add-ons)).

Ist der wirksame Provider (aus der Auswahl des Kunden oder der Festlegung im Tarif) mit einem ausgewählten Add-on nicht kompatibel, markiert die Preisvorschau die Zeile mit `invalid: true` und schließt sie aus den Summen aus; beim Anlegen der Bestellung wird dieses Add-on stillschweigend weggelassen. Auch Pflicht-Add-ons, die mit dem gewählten Provider nicht kompatibel sind, werden weggelassen — Betreiber sollten daher keine Tarife konfigurieren, bei denen ein Pflicht-Add-on nur einen Teil der erlaubten Provider unterstützt.

### Integrierte Stacks und Container

Das hauseigene Modul **Container** (`moduleKey`: `container-manager`) ist ein [integriertes Add-on](#integrierte-add-ons): Sein Katalog-Add-on existiert immer, aber nichts hängt es an Tarife. Admins entscheiden, ob sie es anbieten, entweder in den Add-on-Listen des Tarifs oder als Unter-Add-on des integrierten Stacks (siehe [Unter-Add-ons](#unter-add-ons)). Bestehende Tarife behalten ihre gespeicherten Add-on-Listen; Tarife, die unter der früheren automatischen Regel gespeichert wurden, führen Container also weiterhin als erlaubt und verpflichtend, bis ein Admin sie ändert. Siehe [Container](./container-manager.md).

## Integrierte Add-ons

Hauseigene Add-on-Module (Container, DNS, Domain, Antivirus, Updates, Netzwerk, Interconnect, Application Store, Backups, Alarme) sind **integrierte Add-ons**. Ein Modul deklariert das über `integratedCatalogAddon` (`key`, `name`, `description`); beim Start (in dem Prozess, der die Migrationen ausführt, danach) stellt Decabill sicher, dass jeder Mandant genau ein Katalog-Add-on dafür hat:

- fehlt es, wird es angelegt (`implementationType: module`, der Modulschlüssel, Preis `0` monatlich, Standardwerte aus dem Modul) und `addon.created` gesendet;
- ist eines vorhanden, wird das vorhandene Katalog-Add-on des Moduls samt Konfiguration übernommen (zuerst das mit dem deklarierten Schlüssel, sonst das älteste) und bei Bedarf wieder aktiviert (`addon.updated`). Weitere Katalog-Add-ons desselben Moduls bleiben normale Add-ons;
- ist der deklarierte Schlüssel durch ein anderes Add-on belegt, wird `<key>-integrated` verwendet.

Integrierte Add-ons (`integrated: true` in der API) sind immer aktiv und können nicht gelöscht werden; Schlüssel, Implementierungstyp und Modulschlüssel lassen sich nicht ändern (400). Alles andere (Name, Beschreibung, Preise, Standardwerte, Kompatibilität, Unter-Add-ons, Zähler) ist konfigurierbar. Im Katalog zu stehen bietet sie noch nicht an: Tarife bieten sie erst an, wenn Admins sie in die Add-on-Listen des Tarifs aufnehmen oder als Unter-Add-on anhängen. In der Konsole erscheinen sie als „Modul (integriert)", ohne Löschaktion; Sammelaktionen zum Deaktivieren und Löschen überspringen sie.

## Unter-Add-ons

Katalog-Add-ons, Skripte und integrierte Stacks können weitere Katalog-Add-ons als **Unter-Add-ons** enthalten. Wer das übergeordnete Element wählt, wählt seine Unter-Add-ons mit:

| Art           | Verhalten                                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Optional      | Mit dem übergeordneten Element vorausgewählt und abwählbar; bestellt nur, wenn der Tarif das Add-on erlaubt                 |
| Verpflichtend | Immer zusammen mit dem übergeordneten Element gewählt und gesperrt; implizit erlaubt, auch wenn der Tarif es nicht aufführt |

### Wo Unter-Add-ons gepflegt werden

| Übergeordnet       | Gespeichert in                                                               | Bearbeitet über                                                              |
| ------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Katalog-Add-on     | `childAddonIds` / `mandatoryChildAddonIds` am Add-on                         | `POST /addons`, `POST /addons/{id}`                                          |
| Skript             | `childAddonIds` / `mandatoryChildAddonIds` an der Konfiguration              | `POST /scripts`, `POST /scripts/{id}`                                        |
| Integrierter Stack | `childAddonIds` / `mandatoryChildAddonIds` am integrierten Skript des Stacks | `POST /scripts/{id}` (veraltet: `PUT /integrated-stacks/{key}/child-addons`) |

`mandatoryChildAddonIds` muss eine Teilmenge von `childAddonIds` sein. Unter-Add-ons müssen aktive Katalog-Add-ons des Mandanten sein. Die Validierung lehnt (400) Selbstbezüge, Zyklen, eine Verschachtelung tiefer als **5** Ebenen und mehr als **50** direkte Unter-Add-ons ab. Werden beim Ändern beide Listen weggelassen, bleiben die gespeicherten Unter-Add-ons erhalten.

Code-Module können Unter-Add-ons über den Schlüssel des Katalog-Add-ons deklarieren (`childAddons: [{ addonKey, mandatory }]`, siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md#unter-add-ons)):

- **Add-on-Module** (`DYNAMIC_ADDON_MODULES`) und **Skript-Module** (`DYNAMIC_SCRIPT_MODULES`): Deklarierte Unter-Add-ons kommen zu den gespeicherten hinzu und werden gesperrt angezeigt (`declaredChildAddons` in den Admin-Antworten). Admins können weitere Unter-Add-ons ergänzen.
- **Externe integrierte Stacks** (`DYNAMIC_INTEGRATED_STACK_MODULES`): Eine Deklaration ersetzt die Unter-Add-ons des integrierten Skripts des Stacks; sie sind dann schreibgeschützt (`childAddonsEditable: false`). Hauseigene Stacks und externe Stacks ohne Deklaration bleiben bearbeitbar.

Deklarierte Schlüssel werden zur Laufzeit je Mandant aufgelöst; Schlüssel ohne aktives Katalog-Add-on werden mit einer Warnung übersprungen. Taucht dasselbe Unter-Add-on in mehreren Listen auf, gewinnt „verpflichtend“.

### Tarifeinstellungen

Im Tarifeditor setzt das Anhaken eines Add-ons oder einer Bereitstellungsoption auch die Haken seiner Unter-Add-ons. Optionale Unter-Add-ons lassen sich wieder abwählen, verpflichtende bleiben gesperrt. Beim Speichern werden Pflicht-Unter-Add-ons in `allowedAddonIds` aufgenommen (siehe [Verknüpfung mit Tarifen](#verknüpfung-mit-tarifen)).

### Bestellung

- Pflicht-Unter-Add-ons jedes gewählten Add-ons und der gewählten Bereitstellungsoption werden immer hinzugefügt, auch wenn der Tarif vor der Verknüpfung gespeichert wurde.
- Optionale Unter-Add-ons werden nur hinzugefügt, wenn der Kunde sie ausgewählt lässt und der Tarif sie erlaubt.
- Einmal-Tarife und Provider ohne Add-on-Unterstützung (`supportsAddons: false`) überspringen Unter-Add-ons; solche Bestellungen verhalten sich wie bisher.
- Die Bereitstellung läuft vom übergeordneten Element aus: Skripte und Modul-Hooks von Unter-Add-ons laufen nach ihrem übergeordneten Add-on.

Kunden sehen Unter-Add-ons im Assistenten **Tarif bestellen** direkt unter ihrem übergeordneten Element; Pflicht-Unter-Add-ons sind gesperrt, solange das übergeordnete Element gewählt ist.

### Löschen und Deaktivieren

Ein Add-on lässt sich nicht löschen oder deaktivieren, solange es Unter-Add-on eines anderen Add-ons, einer Skript oder eines integrierten Stacks ist (400 mit den übergeordneten Elementen). Zuerst die Verknüpfung entfernen.

### Webhooks und Berechtigungen

Es gibt keine neuen Webhook-Ereignisse; der Payload von `addon.updated` bleibt unverändert. Zum Bearbeiten von Unter-Add-ons ist `catalog:admin` nötig (Admins und Manager), die Bestell-Endpoints benötigen `catalog:read`. Es gibt keinen neuen Scope.

## Hauseigenes Modul: Container

Integriertes hauseigenes Contributor-Modul (`@decabill/container-manager`, mit dem Konsolenteil `@decabill/container-manager-console`). Es ist in der Registry für Add-on-Module registriert (neben `DYNAMIC_ADDON_MODULES`). Bereitstellung und Rückbau sind reine Bereitschaftsprüfungen ohne Wirkung; die Diagnose läuft per SSH, wenn das Add-on des Abonnements `active` ist. Das Modul deklariert einen Tab in den Servicedetails (`id: container-manager`, Reihenfolge `100`). Code-Module können außerdem ein `nestModule` exportieren, um HTTP bereitzustellen. Details: [Container](./container-manager.md).

## Hauseigenes Modul: DNS

Mitgelieferter Contributor (`@decabill/dns-manager`, mit dem Konsolenteil `@decabill/dns-manager-console`); Modulschlüssel `dns-manager`; ein [integriertes Add-on](#integrierte-add-ons) (Katalog-Add-on automatisch angelegt, immer aktiv, nicht löschbar). Das Modul deklariert den Tab `DNS` in den Servicedetails (`id: dns-manager`, Reihenfolge `110`), in dem Kunden Einträge von Subdomains und eigenen Domains verwalten. `provision` legt die generierten Subdomains der DNS-Zonen-Angebote des Tarifs an; `teardown` gibt Subdomains frei (Einträge werden gelöscht) und löst Kundenzonen vom Service. Die Konfigurationsfelder (`DNS_DEFAULT_ACCESS`, `DNS_RECORD_QUOTA`, `DNS_SUBDOMAIN_LIMIT`, `DNS_ALLOW_CUSTOMER_ZONES`) sind reine Admin-Standardwerte und erscheinen nicht im Bestellformular; Werte aus der Bestellung werden für Limits nie verwendet. Details: [DNS](./dns-manager.md).

## Hauseigenes Modul: Domain

Enthaltener Contributor (`@decabill/domain-manager`, mit dem Konsolenteil `@decabill/domain-manager-console`), der Services liefert, deren Provider ein Registrar ist. Modulschlüssel `domain-manager`, Tab `domain` (Reihenfolge `10`), Scopes `domains:read|write|admin` und `domain_contacts:read|write|admin`, Navigationseinträge `registered-domains` und `domain-contacts` für Kunden und Admins; ein [integriertes Add-on](#integrierte-add-ons). Es benötigt das Add-on DNS (`requiredModules`) und deklariert `serviceKinds: ['domain']`: Es gehört zu jedem Domain-Tarif und wird in Server-Tarifen nie angeboten. Die Registrare sind Provider der Art `domain` und werden wie Server-Provider registriert. Details: [Domains](./domains.md).

## Hauseigene Module: Antivirus, Updates, Netzwerk

Drei Module für die Serververwaltung, gebaut und registriert wie das Add-on Container (eigene Contributor-Module, [integrierte Add-ons](#integrierte-add-ons), kompatibel mit den Images der eingebauten Bereitstellung `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9`):

| Modul              | Modulschlüssel    | Tab (Reihenfolge)         | Scopes                              | Details                          |
| ------------------ | ----------------- | ------------------------- | ----------------------------------- | -------------------------------- |
| Antivirus (ClamAV) | `antivirus`       | `antivirus` (`120`)       | `antivirus:read\|write\|admin`      | [Antivirus](./antivirus.md)      |
| Updates            | `update-manager`  | `update-manager` (`130`)  | `system_updates:read\|write\|admin` | [Updates](./update-manager.md)   |
| Netzwerk           | `network-manager` | `network-manager` (`140`) | `network:read\|write\|admin`        | [Netzwerk](./network-manager.md) |

- **Installation:** Die Aktivierung installiert die Werkzeuge des Moduls im Hintergrund, nach cloud-init, über den Node-Agent oder SSH. Dabei hält sie die Paketsperre, die alle Add-on-Installationen teilen (`/run/decabill-pkg.lock`). Fehlen die Werkzeuge, bietet der Tab die Installation an.
- **Entfernen:** Wie beim Add-on Container bleiben die Werkzeuge bei der Deaktivierung auf dem Server, nur Tab und API verschwinden; Decabill stoppt lediglich seine eigenen Timer. Solange das Add-on aktiv ist, gibt es keine Deinstallationsaktion; jedes Modul hat ein Konfigurationsfeld (`ANTIVIRUS_UNINSTALL_ON_DEACTIVATION`, `UPDATES_UNINSTALL_ON_DEACTIVATION`, `NETWORK_UNINSTALL_ON_DEACTIVATION`, Standard `false`), das bei einer Deaktivierung im laufenden Betrieb deinstalliert. Am Ende des gesamten Abonnements läuft sie nie (der Server wird gelöscht). Wirksame Firewall-Regeln und Routen werden nie entfernt.
- **Lange Vorgänge** (Scans, Paket-Upgrades) laufen als transiente systemd-Units auf dem Server und überstehen so Verbindungsabbrüche; Decabill fragt ihren Zustand ab.

## Hauseigenes Modul: Interconnect

Private Netze über die Server und externen Geräte eines Kunden (WireGuard-Mesh, Hub and Spoke, GRE-, gretap- oder VXLAN-Verbindungen, dynamisches Routing mit FRR, Peering zwischen Kunden), gebaut und registriert wie die Module für die Serververwaltung (eigenes Contributor-Modul, [integriertes Add-on](#integrierte-add-ons), dieselben Images der eingebauten Bereitstellung). Modulschlüssel `interconnect`, Tab `interconnect` (Reihenfolge `150`), Scopes `interconnect:read|write|admin`. Es ist das erste Modul, das die allgemeinen Vertragsfelder unten nutzt: `requiredModules: [{ moduleKey: 'network-manager' }]` (das Add-on Netzwerk wird mitbestellt und lässt sich nicht entfernen, solange Interconnect bleibt), `readiness` des Add-ons Netzwerk (nicht blockierender Beitritt) und die `navigationEntries` `networks` für die Bereiche **Netzwerke** von Kunden und Admins. Konfigurationsfelder `INTERCONNECT_CUSTOMER_ACCESS` (`write`) und `INTERCONNECT_UNINSTALL_ON_DEACTIVATION` (`false`). Details: [Interconnect](./interconnect.md). Andere Module können über `INTERCONNECT_API` Ports zwischen den Mitgliedern eines Netzes belegen; Container nutzt das für Swarms und ergänzt den Navigationseintrag `swarms` für Kunden und Admins.

## Eigenes Modul: Backups

Verschlüsselte Backups eines Service auf Speicher des Kunden (S3, SFTP, FTPS, FTP, WebDAV) und ihre Wiederherstellung, gebaut und registriert wie die Module für die Serververwaltung (eigenes Contributor-Modul, [integriertes Add-on](#integrierte-add-ons), dieselben eingebauten Systeme). Modulschlüssel `backup-manager`, Tab `backups` (Reihenfolge `115`), Scopes `backups:read|write|admin`, `navigationEntries` `backups` und `backup-targets` für Kunden und Admins. `optionalModules` sind das Add-on Container und der Application Store: Sind sie aktiv, lassen sich ihre Projekte, Volumes und Anwendungen auswählen. `canDeactivate` lehnt das Entfernen ab, solange eine Wiederherstellung läuft; vorhandene Backups bleiben danach wiederherstellbar. Konfigurationsfeld `BACKUPS_UNINSTALL_ON_DEACTIVATION` (`false`). Details: [Backups](./backups.md).

## Eigenes Modul: Alarme

Alarme auf Werte, Verbrauch und Zustände eines Service mit Kanälen und Vorlagen, gebaut und registriert wie die Module für die Serververwaltung (eigenes Contributor-Modul, [integriertes Add-on](#integrierte-add-ons), dieselben eingebauten Systeme). Modulschlüssel `alert-manager`, Tab `alert-manager` (Reihenfolge `90`), Scopes `alerts:read|write|admin`, `navigationEntries` `alert-channels` und `alert-presets` für Kunden und Admins. Es braucht kein anderes Add-on. Provider und Module können mit `alertRules` vordefinierte Alarme deklarieren und über einen Dataset-Provider eigene Werte beisteuern. Einzelheiten: [Alarme](./alerts.md).

## Modulabhängigkeiten und Laufzeit-Guards

Code-Module (`BillingAddonModule`) können allgemeine Laufzeitregeln deklarieren. Jedes Modul kann sie nutzen; der Host wertet sie aus, kein Modul muss Interna eines anderen kennen.

| Vertragsfeld                                            | Wirkung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `requiredModules: [{ moduleKey }]`                      | Harte Abhängigkeit von einem anderen Modul auf demselben Dienst. Das aktive Katalog-Add-on dieses Moduls im Mandanten (zuerst das integrierte) wird zum gesperrten **Abhängigkeits**-Unter-Add-on (`dependency: true` an Unter-Add-on-Verknüpfungen, `requiredModules` in `GET /addons/modules`). Es wird bei Bestellung und Konfigurationsänderung zusammen mit dem abhängigen Add-on ausgewählt (implizit erlaubt wie ein Pflicht-Unter-Add-on, auch beim Speichern des Tarifs), **vor** ihm bereitgestellt und **nach** ihm abgebaut. Das Entfernen des abhängigen Add-ons entfernt das benötigte Modul nie; das Entfernen des benötigten Moduls, solange das abhängige bleibt, wird mit `CONFIG_CHANGE_ADDON_REQUIRED` abgelehnt (die Meldung nennt das abhängige Add-on). |
| `optionalModules: [{ moduleKey }]`                      | Weiche Abhängigkeit: Module, mit denen das Modul zusammenarbeitet, wenn sie auf demselben Dienst aktiv sind. Sie werden nie automatisch gewählt, verlangt oder bestellt (`optionalModules` in `GET /addons/modules`); das Modul prüft zur Laufzeit, ob sie aktiv sind (z. B. veröffentlicht der [Application Store](./application-store.md) Hostnamen über das Add-on DNS, wenn es vorhanden ist).                                                                                                                                                                                                                                                                                                                                                                             |
| `guards.canActivate(ctx)` / `guards.canDeactivate(ctx)` | Modulprüfungen, die `{ allowed: true }` oder `{ allowed: false, code, message }` liefern. Sie laufen bei der Bestellung (`phase: 'order'`, nach dem Filter für Provider- und Betriebssystem-Kompatibilität), bei Konfigurationsänderungen (`'config-change'`) und erneut im Worker direkt vor Bereitstellung oder Abbau (`'execution'`). `ctx.activeModuleKeys` ist der Zustand nach der Änderung. Eine Ablehnung, ein Fehler oder ein Guard, der länger als 5 s braucht, lehnt die Änderung mit `ADDON_GUARD_REFUSED` und der Meldung des Moduls ab. Beim Ende des gesamten Abonnements laufen keine Entfernungs-Guards.                                                                                                                                                      |
| `readiness(ctx)`                                        | `ready`, `pending` oder `failed` für einen Dienst (z. B. die Werkzeuge des Moduls sind installiert). Abhängige Module warten im Hintergrund über `AddonRuntimeGuardService.whenReady(subscriptionId, itemId, moduleKey, { timeoutMs, intervalMs })` darauf, statt die Bereitstellung zu blockieren (Jobs für Konfigurationsänderungen werden nach 15 Minuten zurückgeholt). Ohne Hook = immer bereit.                                                                                                                                                                                                                                                                                                                                                                          |

Ein Modul-Add-on, dessen benötigtes Modul nicht Teil der Auswahl ist (kein aktives Katalog-Add-on des Moduls, oder es ist mit Provider oder Betriebssystem nicht kompatibel), wird mit `ADDON_GUARD_REFUSED` abgelehnt. Die Berechtigungsprüfung der Konfigurationsänderung (`GET /subscriptions/{id}/config-change/eligibility`) listet aktive Add-ons, die nicht einzeln entfernt werden können, in `lockedAddons` (`addonId`, `code`, `reason`); die Konsole zeigt sie gesperrt mit Begründung, und die Auswahl der Unter-Add-ons im Adminbereich zeigt benötigte Module gesperrt als „Vom Modul benötigt“.

## Navigationseinträge

Ein Code-Modul kann mit `navigationEntries` eigene Bereiche in der Seitenleiste beitragen (z. B. eine Kundenseite, die mehrere Dienste umfasst), ohne den Host anzupassen:

| Feld             | Bedeutung                                                                                                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`             | Slug in Kleinbuchstaben (`^[a-z][a-z0-9-]{0,63}$`); Routensegment und Schlüssel der Konsolenseite                                                                                       |
| `area`           | `customer` (aufgeführt im Tab **Module** des Dashboards, durchsuchbaren Karten mit Titel und Beschreibung der Seite; eine Karte öffnet sie) oder `admin` (im Bereich **Erweiterungen**) |
| `label`          | Ersatzbeschriftung (max. 100 Zeichen); die Konsole bevorzugt die lokalisierte Beschriftung ihrer Seite                                                                                  |
| `icon`           | Name des Bootstrap-Symbols ohne `bi-` (z. B. `diagram-3`)                                                                                                                               |
| `order`          | Sortierschlüssel (bei Gleichstand nach `id`)                                                                                                                                            |
| `isVisible(ctx)` | Optionale eigene Regel (`ctx: { userId, isAdmin }`), ersetzt die Standardregel unten                                                                                                    |

**Sichtbarkeit.** Standardmäßig erscheint ein Kundeneintrag, solange mindestens ein aktiver, bestellbarer Tarif ein Add-on des Moduls anbietet (im Tarif aufgeführt oder durch eine Bereitstellungsoption oder ein anderes Add-on ergänzt), auch bevor ein Dienst es nutzt, damit Kunden die Grundlagen vorab einrichten können (z. B. Backup-Ziele); er bleibt außerdem, solange einer ihrer Dienste ein ausstehendes oder aktives Add-on des Moduls hat. Contributor-Module, die Kunden etwas ohne Dienst vorbereiten lassen, prüfen dieselbe Regel mit `AddonOfferingService.assertAvailable(userId, moduleKey)` (`403`, `code: ADDON_NOT_OFFERED`). Ein Admin-Eintrag erscheint für Admins und Manager, solange ein aktives Katalog-Add-on des Moduls existiert und mindestens ein Dienst es nutzt. Admin-Einträge werden für Kunden nie aufgelöst, unabhängig davon, was eine Modulregel liefert. Eine Modulregel, die einen Fehler wirft, etwas anderes als `true` liefert oder länger als 2 Sekunden braucht, blendet ihren Eintrag aus. Ungültige Einträge werden übersprungen; nutzen zwei Module dieselbe Kombination aus `area` und `id`, gewinnt das zuerst registrierte Modul.

**API.** `GET /contributor/navigation` (Scope `subscriptions:read`, jede Rolle) liefert die Einträge des angemeldeten Benutzers: `{ customer: [{ id, label, icon, order, moduleKey }], admin: [...] }`, sortiert nach `order`, dann `id`. Zähler oder sonstige Daten sind nicht enthalten.

**Konsole.** Der Konsolen-Contributor des Add-ons registriert je Eintrags-ID eine Seite (`pages: { <id>: { area, routes, label?, title? } }`). Der Host bindet sie unter `/addons/<id>` (Kunde) oder `/administration/extensions/<id>` (Admin, hinter dem Admin-Guard) ein und führt einen Kundenbereich im Tab **Module** des Dashboards (Admin-Bereiche unter **Erweiterungen** der Seitenleiste) nur auf, wenn das Backend den Eintrag liefert **und** die Konsole eine Seite dafür hat; Kundenseiten tragen einen Link **Zurück zum Dashboard** auf diesen Tab. Wird eine Seite geöffnet, deren Eintrag für den Benutzer nicht geliefert wird, leitet die Konsole zum Dashboard (Kunde) bzw. zur Administration um. Die Einträge werden nach der Anmeldung geladen und nach Add-on- und Dienstereignissen neu geladen (Aktivierung, Deaktivierung, Katalogänderungen, Bereitstellung, Konfigurationsänderungen, Kündigung). Die statischen Contributor-Felder `routes` und `navItems` funktionieren weiterhin, sind aber veraltet.

## Bestellung und Lebenszyklus

1. Der Kunde wählt Add-ons → `addonIds` + optional `addonConfigs`; der Server ergänzt Pflicht-Unter-Add-ons und ausgewählt gelassene optionale Unter-Add-ons
2. Zeilen werden als `pending` mit Preis- und Namens-Snapshots sowie aufgelöstem `configSnapshot` angelegt, übergeordnete Add-ons vor ihren Unter-Add-ons
3. Nach erfolgreicher Server-Bereitstellung → interpolierte Skripte sind bereits in den User-Data (übergeordnetes Add-on zuerst); Modul-`provision` → `active` + `addon.activated`
4. Beim Rückbau des Abonnements → Modul-`teardown` → `inactive` + `addon.deactivated`
5. Fehler erzeugen `addon.provision_failed` / `addon.teardown_failed` (Webhook + E-Mail)

### Änderungen während der Laufzeit

Add-ons lassen sich auch zu einem laufenden Abonnement hinzufügen oder daraus entfernen:

- **Hinzufügen:** Pflicht-Unter-Add-ons der hinzugefügten Add-ons kommen mit. Für jedes Add-on, das noch nicht ausstehend oder aktiv ist, wird eine Zeile `pending` angelegt; danach läuft das Modul-`provision`, oder die interpolierte `scriptTemplate` wird per SSH ausgeführt (`root`, Port 22, SSH-Schlüssel der Position). Exit-Code `0` aktiviert die Zeile; jeder andere Wert lässt sie fehlschlagen und bricht den Batch ab.
- **Entfernen:** Pflicht-Unter-Add-ons des entfernten Add-ons werden ebenfalls entfernt, sofern nichts anderes sie noch benötigt. Das Entfernen eines noch benötigten Add-ons (Pflicht im Tarif, Pflicht-Unter-Add-on der Bereitstellungsoption oder eines anderen aktiven Add-ons) wird mit `CONFIG_CHANGE_ADDON_REQUIRED` abgelehnt. Die Zeile wechselt zu `tearing_down`; danach läuft das Modul-`teardown`, oder die interpolierte `deprovisionScriptTemplate` wird per SSH ausgeführt. **Leere bzw. auf null gesetzte `deprovisionScriptTemplate` = reine Statusänderung** (kein Rückgängigmachen per SSH): Die Zeile wird trotzdem `inactive`, und `configSnapshot` wird geleert. Betreiber, die eine Bereinigung auf dem Remote-Host benötigen, müssen ein Umkehrskript bereitstellen.
- **Rückbau des Abonnements:** Eine konfigurierte `deprovisionScriptTemplate` läuft auch, bevor der Server gelöscht wird, und wird übersprungen, wenn die Position keinen SSH-Schlüssel oder keine erreichbare öffentliche IP hat.

Benachrichtigungen an Kunden enthalten allgemeine Meldungen; Skriptausgaben, Konfigurationswerte und Schlüssel werden nie protokolliert oder veröffentlicht.

| Variable                               | Standard | Zweck                                                 |
| -------------------------------------- | -------- | ----------------------------------------------------- |
| `BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS` | `120000` | Harte Abbruchgrenze für ein Remote-Add-on-Skript (ms) |

Betriebs-Checkliste für das Entfernen von Add-ons während der Laufzeit und zugehörige Umgebungsvariablen: [Konfigurationsänderung von Abonnements → Betrieb](./subscription-config-change.md#betrieb).

## Admin-API

| Methode         | Pfad                                    | Zweck                                                      |
| --------------- | --------------------------------------- | ---------------------------------------------------------- |
| GET/POST        | `/addons`                               | Auflisten / anlegen                                        |
| GET/POST/DELETE | `/addons/{id}`                          | Abrufen / ändern / löschen                                 |
| GET/POST        | `/addons/{id}/meters`                   | Nutzungszähler auflisten / zuordnen                        |
| POST/DELETE     | `/addons/{id}/meters/{meterId}`         | Überschreibung ändern / Zuordnung lösen                    |
| GET             | `/addons/modules`                       | Registrierte Module + deklarierte Zähler und Unter-Add-ons |
| GET             | `/integrated-stacks`                    | Veraltet: integrierte Stacks mit ihren Unter-Add-ons       |
| PUT             | `/integrated-stacks/{key}/child-addons` | Veraltet: stattdessen `POST /scripts/{id}`                 |

Add-on-Antworten enthalten die zugeordneten Zähler (optional mit abweichendem Stückpreis und abweichender Inklusivnutzung). Modul-Add-ons synchronisieren beim Anlegen und Ändern ihre deklarierten Zähler als erforderlich (`source=module`); erforderliche Zähler lassen sich nicht lösen. Siehe [Nutzungszähler](./usage-meters.md).

## Kunden-API

| Methode | Pfad                         | Zweck                                                                                                                                                         |
| ------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET     | `/service-plans/{id}/addons` | Bestellbare Add-ons (einschließlich `orderFields`, `childAddons` und `onlyAsChild`; keine geheimen Werte). Optional filtert `?provider=` nach Kompatibilität. |
| POST    | `/pricing/preview`           | `addonIds` für Live-Summen mitsenden; inkompatible Add-ons liefern `addonLines[].invalid` und werden aus den Summen ausgeschlossen                            |
| POST    | `/subscriptions`             | `addonIds` + optional `addonConfigs` mitsenden; inkompatible Add-ons lässt der Server weg                                                                     |

## Benachrichtigungen

Zu den Ereignissen `addon.*`, einschließlich `addon.collection_failed` (nur Webhook), siehe [Webhooks](./webhooks.md) und [E-Mail-Benachrichtigungen](./email-notifications.md).

## Weiterführende Dokumentation

- [Container](./container-manager.md) Add-on zur Diagnose von Docker-Hosts und Service-Tab
- [DNS](./dns-manager.md) Add-on für DNS-Zonen und Service-Tab
- [Domains](./domains.md) Add-on Domain und Registrare
- [Servicedetails](./service-details.md) Tabs und Erweiterungs-Registry
- [Dynamische Provider-Plugins](./dynamic-provider-plugins.md) `DYNAMIC_ADDON_MODULES` und `configFields`
- [Skripte](./scripts.md) Muster für Umgebungsvariablen und zufällige Standardwerte
- [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md) Betriebssystem-Images und Kompatibilitätslisten
- [Servicetypen und Tarife](./service-types-and-plans.md) Zuordnung von Add-ons zu Tarifen im Katalog
- [Abonnements](./subscriptions.md) Lebenszyklus von Add-ons bei Abonnementbestellungen
- [Nutzungszähler](./usage-meters.md) Zählerzuordnungen bei Add-ons und abgegrenzte Nutzungsabrechnung
