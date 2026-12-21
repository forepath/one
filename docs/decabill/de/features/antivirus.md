<!-- nav: Antivirus -->

# Antivirus

Eigenes Decabill-Add-on-Modul, das den quelloffenen Virenscanner [ClamAV](https://www.clamav.net/) auf dem Server eines Service betreibt: Signaturdatenbank und ihre Aktualisierung, Scans auf Abruf und nach Zeitplan, Funde und eine Quarantäne, alles in einem Tab **Antivirus** auf der Seite [Servicedetails](./service-details.md).

Antivirus ist ein **in sich geschlossener eigener Contributor**, wie der [Container Manager](./container-manager.md):

- **Backend** (`contributors/antivirus`): Nest-Modul mit Controllern, Services, Entities, Repositories, Einstellungen, Sammel-Job und der Definition des Add-on-Moduls. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Jobs, Einstellungen, `getServiceSummary`).
- **Konsole** (`contributors/antivirus`): das Modul `antivirusContributorUi` mit Service-Tab, NgRx-Store, HTTP-Service, Typen und den Bezeichnungen seiner Einstellungen.

## Übersicht

| Aspekt           | Details                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| Katalogschlüssel | `antivirus`                                                                                                  |
| Modulschlüssel   | `antivirus`                                                                                                  |
| Typ              | `module` (eigener Contributor; integriertes Add-on)                                                          |
| Service-Tab      | `id: antivirus`, Bezeichnung `Antivirus`, `order: 120`                                                       |
| Aktivierung      | Installiert ClamAV im Hintergrund (siehe [Installation und Entfernung](#installation-und-entfernung))        |
| Deaktivierung    | ClamAV bleibt auf dem Server, die geplanten Scans von Decabill enden (auf Wunsch wird ClamAV entfernt)       |
| Kompatibilität   | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (wie die eingebaute Bereitstellung) |
| Preise           | Mit Preis `0` angelegt; vom Admin wie jedes andere Add-on konfigurierbar                                     |

Antivirus ist ein **integriertes Add-on**: Decabill hält sein Katalog-Add-on in jedem Mandanten vor (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)). Es ist immer aktiv und kann nicht gelöscht werden; Schlüssel, Implementierungstyp und Modulschlüssel sind fest. Hängen Sie es wie jedes andere Add-on an Tarife an.

### Konfigurationsfelder

Admin-Standardwerte am Katalog-Add-on (nicht im Bestellformular). Decabill liest sie bei Installation und Deaktivierung aus dem **aktuellen** Katalog-Add-on, nie aus den bei der Bestellung gespeicherten Werten; Schalter akzeptieren `true`, `1` oder `yes` (beliebige Schreibweise):

| Feld                                  | Standard | Bedeutung                                                                                                               |
| ------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| `ANTIVIRUS_SCANNER_MODE`              | `auto`   | `auto`: residenter Scanner (clamd) ab 3 GiB RAM, sonst auf Abruf; `daemon`; `on-demand`                                 |
| `ANTIVIRUS_UNINSTALL_ON_DEACTIVATION` | `false`  | `true`: Wird das Add-on bei einem laufenden Service entfernt, wird auch ClamAV entfernt (nie beim Ende des Abonnements) |

## Der Tab

| Bereich      | Inhalt                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linke Spalte | Gruppen mit mitlaufenden Überschriften: **Status** (ClamAV mit Aktualität der Signaturen), **Scans** (neueste zuerst, mit Ergebnis), **Quarantäne** (Anzahl), **Zeitplan**; eine Suche; **+** startet einen Scan, Aktualisieren-Schaltfläche                                                                                                                                                  |
| Status       | ClamAV-Version, Anzahl Signaturen, letzte Aktualisierung, automatische Aktualisierung, Scanner, Arbeitsspeicher; die Datenbanken (`main`, `daily`, `bytecode`) mit Version, Build-Datum und Signaturen; **Signaturen aktualisieren**; Einstellungen. Solange das Add-on aktiv ist, lässt sich ClamAV hier nicht entfernen (siehe [Installation und Entfernung](#installation-und-entfernung)) |
| Scan         | Auslöser (manuell, geplant), Umfang, Beginn, Ende, gescannte und infizierte Dateien; während des Laufs die Scanner-Ausgabe (alle 10 Sekunden neu) und **Scan stoppen**; Funde mit **In Quarantäne verschieben** und **Datei löschen**                                                                                                                                                         |
| Quarantäne   | Dateien in Quarantäne mit Signatur, Datum und Größe; **Wiederherstellen** und **Datei löschen**                                                                                                                                                                                                                                                                                               |
| Zeitplan     | Aus, täglich oder wöchentlich (Tag und Uhrzeit, Serverzeit); ganzes System oder ausgewählte Ordner                                                                                                                                                                                                                                                                                            |

Ohne ClamAV zeigt die Liste **ClamAV installieren**. Jede zerstörende Aktion fragt vorher nach. Die Aktionen im Inhaltsbereich sind dezente Symbolschaltflächen (die Bezeichnung erscheint als Tooltip). Während ein Scan oder eine Installation läuft, aktualisiert sich der Tab alle 15 Sekunden.

### Signaturen

Der Dienst von freshclam hält die Datenbanken aktuell (`Checks` pro Tag, 1 bis 50; der offizielle Mirror erlaubt bis zu 24). **Signaturen aktualisieren** startet freshclam sofort (sein Dienst wird dafür angehalten); ein laufender residenter Scanner lädt die neuen Signaturen. Signaturen, die älter als drei Tage sind, gelten als **Veraltet**. Für neue Installationen lässt sich ein eigener Mirror setzen (siehe [Regelmäßige Erfassung](#regelmäßige-erfassung)).

### Scanner-Modus

| Modus     | Bedeutung                                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| Resident  | `clamd` hält die Signaturen im Speicher (etwa 1,2 GB); Scans nutzen `clamdscan --multiscan --fdpass` und starten sofort     |
| Auf Abruf | Kein Daemon; jeder Scan startet `clamscan` und lädt zuerst die Signaturen (langsamerer Start, kein Speicher zwischen Scans) |

### Scans

Ein Scan umfasst das ganze System (alles außer `/proc`, `/sys`, `/dev` und `/run`) oder bis zu 16 Ordner (absolute Pfade aus Buchstaben, Ziffern und `._/@+=,:~-`, ohne `.`- oder `..`-Segmente). Er läuft auf dem Server als eigene systemd-Unit (`decabill-antivirus-<scanId>`) und läuft daher weiter, wenn die Konsole geschlossen wird oder SSH abbricht. Pro Service läuft ein Scan gleichzeitig: Decabill lehnt einen zweiten Start ab (ein eindeutiger Datenbankindex macht die Prüfung atomar), und der Server überspringt selbst einen geplanten Scan, solange ein anderer läuft (ein manueller Scan neben einem laufenden endet mit Exit-Code `75`). Geplante Scans startet der systemd-Timer `decabill-antivirus-scheduled.timer` ohne Decabill; der Sammel-Job übernimmt ihre Ergebnisse.

Die Exit-Codes des Scanners bestimmen das Ergebnis: `0` sauber, `1` infizierte Dateien gefunden, `2` mit Zusammenfassung: mit Warnungen beendet (nicht lesbare Dateien), alles andere: fehlgeschlagen. Pro Scan werden bis zu 500 Funde gespeichert; der Rest wird gezählt (`findingsTruncated`). Fund-Einträge, die der Parser als nicht vertrauenswürdig ablehnt (siehe [Quarantäne](#quarantäne)), werden getrennt gezählt (`rejectedRecords`) und als Hinweis angezeigt: Prüfen Sie diese Dateien direkt auf dem Server. Der residente Scanner (`clamdscan`) meldet keine Dateianzahl, daher zeigt **Gescannte Dateien** bei seinen Scans keinen Wert.

### Quarantäne

Dateien in Quarantäne liegen in `/var/lib/decabill/antivirus/quarantine` (Verzeichnis `0700`, Dateien `0600`, Eigentümer root), zusammen mit ursprünglichem Pfad, Modus und Eigentümer.

clamscan gibt Dateinamen ungefiltert aus, Dateinamen sind also nicht vertrauenswürdig: Ein Name mit Zeilenumbruch könnte im Log einen Fund für einen beliebigen Pfad vortäuschen. Jede Dateiaktion prüft deshalb auf dem Server unmittelbar vor dem Handeln:

| Prüfung                                                                                                                     | Quarantäne              | Löschen | Wiederherstellen | Ablehnung                                                  |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------- | ---------------- | ---------------------------------------------------------- |
| Kein Symlink im ganzen Pfad (`realpath -e` gleich dem Pfad), reguläre Datei, keine Steuerzeichen                            | ja                      | ja      | nur Ordner       | „contains a symbolic link …“                               |
| Dieselbe Datei wie nach dem Scan (`device:inode`, beim Abschluss des Scans gespeichert)                                     | ja                      | ja      | -                | „The file changed since the scan“                          |
| Der Scanner meldet die Datei weiterhin (erneuter Scan dieser einen Datei)                                                   | ja                      | ja      | -                | „The scanner no longer reports this file“                  |
| Kein Systemordner (`/etc`, `/usr`, `/bin`, `/sbin`, `/lib*`, `/boot`, `/proc`, `/sys`, `/dev`, `/run`, `/var/lib/decabill`) | nur Pseudo-Dateisysteme | ja      | ja               | „Files in system folders cannot be deleted or restored“    |
| Ziel existiert nicht; Ordner gehört root oder dem ursprünglichen Eigentümer                                                 | -                       | -       | ja               | „A file already exists …“ oder „… belongs to another user“ |

Fund-Einträge, denen der Parser nicht trauen kann (Steuerzeichen oder ein Eintrag, der einen unvollständigen Dateinamen der Vorzeile fortsetzt), werden verworfen und nur gezählt. Eine wiederhergestellte Datei ist eine neue Datei: Sie lässt sich nach dem nächsten Scan wieder bearbeiten.

## Installation und Entfernung

| Wann                                           | Was passiert                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add-on aktiviert (Bestellung oder später)      | Im Hintergrund: auf cloud-init warten, die Paketsperre des Hosts nehmen (`/run/decabill-pkg.lock`, gemeinsam mit den anderen Add-ons), installieren, Signaturen laden, freshclam und (je nach Scanner-Modus) clamd starten                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **ClamAV installieren** im Tab                 | Dieselbe Installation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Add-on bei einem laufenden Service deaktiviert | ClamAV bleibt; die geplanten Scans von Decabill enden. Mit `ANTIVIRUS_UNINSTALL_ON_DEACTIVATION=true` am Katalog-Add-on wird ClamAV im Hintergrund entfernt: nur die Pakete, die die Installation hinzugefügt hat (festgehalten in `/etc/decabill/antivirus/installed-packages`; sie bleiben, wenn andere Pakete von ihnen abhängen, nie Kernpakete), der Scan-Runner, die Units und die Scan-Dateien. Die Quarantäne, ein ClamAV, das vor Decabill da war, und EPEL bleiben. Läuft noch eine Installation (etwa nach einer schnellen Reaktivierung), wartet die Entfernung im Hintergrund darauf (Prüfung alle 15 Sekunden, höchstens 45 Minuten; ein Abbruch wird als Warnung protokolliert). Fehler auf dem Host lassen die Deaktivierung nie scheitern |
| Abonnement endet                               | Nichts auf dem Server (er wird gelöscht)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Pakete je Basis-Image:

| Image                      | Pakete                                                                                                | Dienste                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Ubuntu, Debian             | `clamav`, `clamav-daemon`, `clamav-freshclam`                                                         | `clamav-daemon`, `clamav-freshclam` |
| Rocky, Alma, CentOS Stream | EPEL (`epel-release`, bei CentOS Stream auch `epel-next-release`), `clamav`, `clamd`, `clamav-update` | `clamd@scan`, `clamav-freshclam`    |

Unter Enterprise Linux setzt die Installation außerdem `LocalSocket` in `/etc/clamd.d/scan.conf` und den SELinux-Schalter `antivirus_can_scan_system`. Die Ausgabe der Installation steht in `/var/log/decabill-antivirus-install.log`. Eine fehlgeschlagene Installation veröffentlicht `addon.collection_failed`.

Dateien von Decabill: `/etc/decabill/antivirus` (Unit-Namen, Scanner-Modus, Zeitplan), `/usr/local/lib/decabill/antivirus/scan.sh` (Scan-Runner), `/var/lib/decabill/antivirus` (Scan-Läufe und Quarantäne), `decabill-antivirus-scheduled.service` / `.timer`.

## REST-API

Setzt ein **aktives** Abonnement-Add-on mit `moduleKey: antivirus` und einen erreichbaren Server voraus (verbundener [Node-Agent](./node-agent.md) oder SSH-Schlüssel und öffentliche IP).

| Zielgruppe | Methode | Pfad (`/subscriptions/{subscriptionId}/items/{itemId}/antivirus/…`)               | Scope             |
| ---------- | ------- | --------------------------------------------------------------------------------- | ----------------- |
| Kunde      | GET     | `` (Status und die letzten 50 Scans)                                              | `antivirus:read`  |
| Kunde      | GET     | `scans/{scanId}` (mit Funden; Scanner-Ausgabe während des Laufs oder bei Fehlern) | `antivirus:read`  |
| Kunde      | POST    | `scans` (`target: full\|paths`, `paths`)                                          | `antivirus:write` |
| Kunde      | POST    | `scans/{scanId}/cancel`                                                           | `antivirus:write` |
| Kunde      | POST    | `scans/{scanId}/findings/{findingId}/{quarantine\|delete}`                        | `antivirus:write` |
| Kunde      | GET     | `quarantine`                                                                      | `antivirus:read`  |
| Kunde      | POST    | `quarantine/{entryId}/{restore\|delete}`                                          | `antivirus:write` |
| Kunde      | POST    | `signatures/update`                                                               | `antivirus:write` |
| Kunde      | PUT     | `schedule` (`frequency`, `time`, `weekday`, `paths`)                              | `antivirus:write` |
| Kunde      | PUT     | `settings` (`scannerMode`, `checksPerDay`)                                        | `antivirus:write` |
| Kunde      | POST    | `install` (im Hintergrund)                                                        | `antivirus:write` |
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/antivirus/…`        | `antivirus:admin` |

Schreibende Kundenaufrufe sind auf 30 pro Minute begrenzt. Fehler auf dem Host antworten mit `409` und einer allgemeinen Meldung (nie Scanner-Ausgabe); fehlt ClamAV, zeigt der Status `installed: false`.

Die Item-Details enthalten `addonSummaries.antivirus` (`installed`, `signatureVersion`, `signaturesUpdatedAt`, `lastScanAt`, `lastInfectedCount`, `quarantineCount`, `lastCollectedAt`) aus `billing_antivirus_summaries`.

## Regelmäßige Erfassung

Der Contributor-Job `collect-status` des Add-on-Moduls `antivirus` läuft wie der Job des Container Managers auf dem Billing-Worker:

| Einstellung                             | Standard | Bedeutung                                                                                        |
| --------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `BILLING_ANTIVIRUS_COLLECT_INTERVAL`    | `300000` | Intervall des Jobs (ms, begrenzt auf 15 s bis 24 h; Neustart nötig)                              |
| `BILLING_ANTIVIRUS_COLLECT_CONCURRENCY` | `3`      | Parallel gelesene Server                                                                         |
| `BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS` | `90`     | Ältere Scans (mit Funden) werden gelöscht, auch die Scan-Dateien auf den Servern                 |
| `BILLING_ANTIVIRUS_DATABASE_MIRROR`     | leer     | HTTPS-URL eines eigenen ClamAV-Mirrors (freshclam `PrivateMirror`), gilt für neue Installationen |

Die Einstellungen stehen unter **Administration → Einstellungen → Provider → Add-ons → Antivirus**. Jeder Lauf wendet zuerst die Aufbewahrung auf den ganzen Mandanten an (auch auf Scans von Services, deren Add-on oder Abonnement geendet hat), liest dann den Status jedes Service, übernimmt geplante Scans und schließt beendete Scans ab (Funde, Webhooks, E-Mail). Das Öffnen des Tabs tut dasselbe für diesen Service, sodass Ergebnisse ohne Warten auf den Job erscheinen. Nur ein Leser schließt einen Scan ab (atomarer Statuswechsel von `running`); Ergebnisse werden pro Scan genau einmal gemeldet.

## Sicherheit

- Kundenrouten setzen voraus, dass das Abonnement dem Kunden gehört (sonst 404), lebt und ein aktives bereitgestelltes Item hat; gesperrte Services antworten Kunden mit 403, Admins behalten den Zugriff
- Admin-Routen setzen ADMIN oder MANAGER und `antivirus:admin` voraus
- Scan-Pfade werden geprüft (Muster, keine `.`- / `..`-Segmente, höchstens 16) und gequotet; Pfade von Funden erreichen den Server nur base64-kodiert; IDs sind UUIDs
- Quarantäne, Löschen und Wiederherstellen führen auf dem Server die Pfadprüfungen aus [Quarantäne](#quarantäne) aus: kein Symlink im Pfad, dieselbe Datei wie nach dem Scan, erneuter Scan, keine Systemordner; Wiederherstellen überschreibt nie und schreibt nur in Ordner von root oder dem ursprünglichen Eigentümer
- Webhooks, Audit-Einträge und E-Mails enthalten nur IDs, Zahlen und Namen, nie Pfade, Signaturen oder Scanner-Ausgabe
- Befehle laufen als root über den Node-Agent oder SSH (siehe [Akzeptierte Risiken](../security/accepted-risks.md))

## Benachrichtigungen

| Ereignis                    | Kanal                        | Wann                                                          |
| --------------------------- | ---------------------------- | ------------------------------------------------------------- |
| `antivirus_scan.completed`  | Webhook                      | Ein manueller oder geplanter Scan ist beendet                 |
| `antivirus_scan.failed`     | Webhook                      | Ein Scan ist fehlgeschlagen oder abgebrochen (nicht gestoppt) |
| `antivirus_threat.detected` | Webhook und E-Mail (SERVICE) | Ein beendeter Scan hat infizierte Dateien gefunden            |
| `addon.action_performed`    | Webhook                      | Eine Scan-, Fund-, Quarantäne-, Zeitplan- oder Setup-Aktion   |
| `addon.collection_failed`   | Webhook                      | Statuserfassung oder Installation sind fehlgeschlagen         |

Scan-Ereignisse enthalten `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `scanId`, `kind`, `status`, `infectedFiles` und `scannedFiles`; `antivirus_threat.detected` die IDs, `kind` und `infectedFiles`. Die E-Mail folgt der [Benachrichtigungsweiterleitung](./email-notifications.md) des Kunden in der Gruppe **Service**. Aktionen werden als `antivirus.<resourceType>.<action>` protokolliert (zum Beispiel `antivirus.scan.start`, `antivirus.finding.quarantine`, `antivirus.clamav.install`). Siehe [Webhooks](./webhooks.md).

## Verwandte Themen

- [Add-ons](./addons.md)
- [Container Manager](./container-manager.md)
- [Servicedetails](./service-details.md)
- [Node-Agent](./node-agent.md)
