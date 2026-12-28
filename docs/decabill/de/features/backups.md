<!-- nav: Backups -->

# Backups

Mitgeliefertes Decabill-Add-on-Modul, das einen Service auf **Speicher sichert, den der Kunde mitbringt**, und ihn wiederherstellt: den gesamten Server, Ordner, Docker-Compose-Projekte, Volumes oder Anwendungen des [Application Store](./application-store.md). Backups werden auf dem Server verschlüsselt, bevor sie ihn verlassen, laufen standardmäßig jede Nacht und funktionieren bei jedem Provider gleich. Snapshots oder Backups des Providers sind davon unabhängig und werden nicht angetastet.

Kunden öffnen **Backups** und **Backup-Ziele** im Tab **Add-ons** des Dashboards; jeder Service mit dem Add-on zeigt auf der Seite [Servicedetails](./service-details.md) einen Tab **Backups**. Admins finden die Backups und Ziele aller Kunden im Bereich **Erweiterungen** der Seitenleiste.

Das Add-on Backups ist ein **in sich geschlossener mitgelieferter Contributor**:

- **Backend** (`contributors/backup-manager`): Nest-Modul mit Controllern, Services, Entities, Repositories, Einstellungen, Worker-Job und der Definition des Add-on-Moduls. Container und Anwendungen werden über die internen Modul-APIs der Add-ons [Container](./container-manager.md) und Application Store gelesen.
- **Konsole** (`contributors/backup-manager`): Service-Tab, die beiden Seiten, Bezeichnungen der Einstellungen und Benachrichtigungen.

## Übersicht

| Aspekt           | Detail                                                                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `backup-manager`                                                                                                                                                            |
| Modulschlüssel   | `backup-manager`                                                                                                                                                            |
| Typ              | `module` (mitgelieferter Contributor), integriertes Add-on (immer im Katalog, nicht löschbar)                                                                               |
| Optionale Module | `container-manager` und `application-store` (`optionalModules`): Sind sie für den Service aktiv, lassen sich ihre Projekte, Volumes und Anwendungen in einem Plan auswählen |
| Service-Tab      | `id: backups`, Bezeichnung `Backups`, `order: 115`                                                                                                                          |
| Navigation       | Kunde und Admin: `backups` (Backups und Wiederherstellungen aller Services) und `backup-targets`                                                                            |
| Kompatibilität   | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (die eingebauten Systeme)                                                                          |
| Aktivierung      | Installiert die Werkzeuge im Hintergrund und legt den Plan **Nightly** an                                                                                                   |
| Deaktivierung    | Beendet die Pläne; vorhandene Backups bleiben auf dem Ziel, gelistet und wiederherstellbar. Wird abgelehnt, solange eine Wiederherstellung läuft                            |
| Preis            | Mit Preis `0` registriert; vom Admin wie bei jedem anderen Add-on einstellbar                                                                                               |

Backups ist ein **integriertes Add-on** (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)). Admins ordnen es Plänen wie jedes andere Add-on zu.

### Konfigurationsfelder (Katalogvorgaben)

| Schlüssel                           | Standard | Bedeutung                                                                                                                                                                |
| ----------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BACKUPS_UNINSTALL_ON_DEACTIVATION` | `false`  | `true`: Beim Entfernen des Add-ons von einem laufenden Service werden auch die Backup-Werkzeuge vom Server entfernt. Wird immer aus dem aktuellen Katalog-Add-on gelesen |

## Ziele

Ein Ziel gehört einem Kunden und gilt für alle seine Services. Das erste Ziel ist das **Standardziel**; jederzeit kann ein anderes zum Standard werden. Admins können Ziele im Auftrag eines Kunden verwalten, gespeicherte Zugangsdaten kann aber niemand auslesen. Kunden können Ziele vorbereiten, bevor ein Service das Add-on hat. Bietet kein aktiver Tarif es an und hat es keiner ihrer Services, werden Anlegen und Ändern von Zielen abgelehnt (`403`, `code: ADDON_NOT_OFFERED`); Ansehen und Löschen bleiben möglich.

| Typ    | Verbindung                                                                                       | Anmeldung                                         |
| ------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| S3     | Jeder S3-kompatible Speicher: Endpunkt (leer für AWS), Region, Bucket, Ordner                    | Zugriffsschlüssel und geheimer Schlüssel          |
| SFTP   | Server, Port, Ordner; der Host-Schlüssel wird bei der ersten Verbindung gespeichert (gepinnt)    | Passwort oder privater Schlüssel (mit Passphrase) |
| FTPS   | Server, Port, Ordner; explizites oder implizites TLS                                             | Benutzername und Passwort                         |
| FTP    | Server, Port, Ordner; die Konsole warnt, weil die Zugangsdaten unverschlüsselt übertragen werden | Benutzername und Passwort                         |
| WebDAV | URL, Ordner                                                                                      | Benutzername und Passwort (optional)              |

**Verbindung testen** läuft auf dem Server eines Service des Kunden, nie von Decabill aus: Der Server schreibt eine kleine Datei, liest sie zurück und löscht sie. Ändert sich die Adresse eines Ziels, müssen die Zugangsdaten erneut eingegeben werden. Gespeicherte Zugangsdaten gehen so nur an den Server, für den sie eingegeben wurden.

Ein Ziel, das einem Plan fest zugeordnet ist oder gerade von einem Backup oder einer Wiederherstellung verwendet wird, lässt sich nicht löschen. Beim Löschen verschwinden das Ziel und die Liste seiner Backups aus Decabill; die Daten auf dem Ziel bleiben.

## Pläne

Ein Plan legt fest, **was** gesichert wird, **wann**, **wohin** und **wie lange** es aufbewahrt wird. Ein Service kann bis zu 20 Pläne haben.

| Teil         | Möglichkeiten                                                                                                                                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inhalt       | Gesamter Server oder eine beliebige Mischung aus Ordnern, Anwendungen, Compose-Projekten und Docker-Volumes; Einträge, die ausgelassen werden                                                                   |
| Zeitplan     | Alle 1, 2, 3, 4, 6, 8 oder 12 Stunden, täglich, wöchentlich oder monatlich, in einer wählbaren Zeitzone                                                                                                         |
| Ziel         | **Standardziel** (folgt einer Änderung des Standards) oder ein festes Ziel. Ältere Backups bleiben auf dem Ziel, auf dem sie erstellt wurden                                                                    |
| Verfahren    | **Inkrementell** (nur Änderungen werden gespeichert; auf Wunsch jede Woche, jeden Monat oder jedes Quartal eine neue komplette Kopie) oder **Vollständig** (jedes Backup ist eine komplette, unabhängige Kopie) |
| Aufbewahrung | Anzahl täglicher, wöchentlicher und monatlicher Backups (Standard 7, 4 und 3). Backups der letzten 24 Stunden bleiben immer erhalten                                                                            |
| Option       | Container anhalten, während ihre Dateien kopiert werden (standardmäßig aus)                                                                                                                                     |

Beim Aktivieren des Add-ons entsteht der Plan **Nightly**: gesamter Server, inkrementell, Standardziel, zu einer über die Services verteilten Uhrzeit zwischen 01:00 und 05:00. Ohne Ziel bleibt der Plan aktiv und zeigt **Wartet auf ein Ziel**; der Tab, die Zusammenfassung und die Aufgabenliste des Teams weisen darauf hin. Er startet von selbst, sobald ein Ziel vorhanden ist.

### Was ein Backup enthält

- **Gesamter Server**: alle Dateien auf lokalen Dateisystemen, ohne temporären Speicher (`/tmp`, `/run`, Swap), systemd-Journal, Container-Images und Netzlaufwerke.
- **Projekte und Anwendungen**: der Projektordner, seine Volumes und die eingebundenen Ordner.
- **Datenbanken** werden im laufenden Betrieb exportiert: PostgreSQL, MySQL, MariaDB und MongoDB in Containern und, beim gesamten Server, auf dem Server selbst. Schlägt ein Export fehl, wird das Backup **mit Hinweisen abgeschlossen**; die Dateien der Datenbank sind in jedem Fall enthalten.

Jeder Backup-Satz wird bei FTP- und FTPS-Zielen nach dem Hochladen geprüft, bei den anderen einmal pro Woche. Findet eine Prüfung Fehler, beginnt das nächste Backup eine neue komplette Kopie.

## Wiederherstellung

| Was                | Wohin                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------- |
| Dateien und Ordner | An den ursprünglichen Ort oder in einen anderen Ordner                                       |
| Compose-Projekte   | In ihren ursprünglichen Ordner, mit Volumes; Datenbanken werden aus dem Export eingespielt   |
| Docker-Volumes     | In das Volume mit demselben Namen                                                            |
| Datenbankexporte   | Als Dateien in einen Ordner                                                                  |
| Gesamter Server    | Auf einen Server mit derselben Betriebssystemversion und Architektur; er startet am Ende neu |

Jede Wiederherstellung kann auf **denselben oder einen anderen Service desselben Kunden** gehen, für den das Add-on aktiv ist. Bevor etwas ersetzt wird, erstellt Decabill ein **Sicherheits-Backup** (abschaltbar); schlägt es fehl, wird nichts verändert. Vorhandene Projekte und Volumes werden nur ersetzt, wenn das ausdrücklich erlaubt ist.

Die Wiederherstellung des **gesamten Servers** behält, was der Zielserver braucht, um erreichbar zu bleiben: Bootloader und Kernel, Datenträger, Netzwerk, Hostname, SSH-Zugang und Schlüssel sowie alles, was Decabill verwaltet (zum Beispiel den Node-Agent). Dateien unter `/mnt` und `/media`, wo meist zusätzliche Datenträger liegen, bleiben ebenfalls außen vor; die Wiederherstellung weist darauf hin, und sie lassen sich als Dateien wiederherstellen. Sie muss in der Konsole ausdrücklich bestätigt werden.

Um die Daten eines Datenbankcontainers zurückzuholen, stellen Sie sein **Projekt** wieder her: Der Export wird eingespielt, bevor sich die Anwendungen verbinden.

### Wiederherstellungspaket

Kunden können für jeden Service ein **Wiederherstellungspaket** herunterladen: eine Textdatei mit den Ordnern und Verschlüsselungspasswörtern seiner Backups. Zusammen mit den Zugangsdaten des Ziels lassen sich die Backups damit mit [restic](https://restic.net) und ohne Decabill öffnen. Der Download benötigt das Kontopasswort und, falls eingerichtet, den zweiten Faktor. Admins können es nicht herunterladen.

## Werkzeuge auf dem Server

| Werkzeug | Version  | Zweck                                              |
| -------- | -------- | -------------------------------------------------- |
| restic   | `0.20.0` | Verschlüsselte, deduplizierte Backup-Sätze         |
| rclone   | `1.76.1` | Verbindung zu SFTP-, FTPS-, FTP- und WebDAV-Zielen |

Beide werden mit festen Prüfsummen nach `/opt/decabill-backup` installiert (amd64 und arm64) und berühren keine Pakete der Distribution. Der Tab zeigt eine fehlgeschlagene Installation an und bietet einen neuen Versuch. Backups und Wiederherstellungen laufen auf dem Server als eigenständige systemd-Units und laufen weiter, wenn die Verbindung zu Decabill abbricht. Pro Server läuft immer nur eines davon.

## REST-API

| Zielgruppe | Methode | Pfad                                                                                    | Scope           |
| ---------- | ------- | --------------------------------------------------------------------------------------- | --------------- |
| Kunde      | GET     | `/subscriptions/{subscriptionId}/items/{itemId}/backup-manager` (Status und Pläne)      | `backups:read`  |
| Kunde      | GET     | `…/backup-manager/content-options` (Projekte, Volumes und Anwendungen)                  | `backups:read`  |
| Kunde      | POST    | `…/backup-manager/setup` (Werkzeuge erneut installieren)                                | `backups:write` |
| Kunde      | POST    | `…/backup-manager/plans`; PUT, DELETE `…/plans/{planId}`; POST `…/plans/{planId}/run`   | `backups:write` |
| Kunde      | POST    | `…/backup-manager/recovery-kit` (Kontopasswort und zweiter Faktor)                      | `backups:write` |
| Kunde      | GET     | `/contributor/addon/backup-manager/services`                                            | `backups:read`  |
| Kunde      | GET     | `/contributor/addon/backup-manager/targets`, `…/targets/{id}`                           | `backups:read`  |
| Kunde      | POST    | `…/targets`; PUT, DELETE `…/targets/{id}`; POST `…/targets/{id}/default`, `…/{id}/test` | `backups:write` |
| Kunde      | GET     | `…/backups`, `…/backups/{id}`, `…/backups/{id}/browse`                                  | `backups:read`  |
| Kunde      | POST    | `…/backups/{id}/cancel`, `…/backups/{id}/restore`; DELETE `…/backups/{id}` (`keepData`) | `backups:write` |
| Kunde      | GET     | `…/restores`, `…/restores/{id}`                                                         | `backups:read`  |
| Kunde      | POST    | `…/restores/{id}/cancel` (nur, bevor etwas verändert wird)                              | `backups:write` |
| Admin      | gleich  | Dieselben Pfade unter `/admin/billing/…`, ohne das Wiederherstellungspaket              | `backups:admin` |

Die Servicedetails enthalten `addonSummaries['backup-manager']` (`planCount`, `waitingForTarget`, `failing`, `lastSuccessAt`, `nextRunAt`). `DELETE …/backups/{id}?keepData=true` entfernt nur den Eintrag, zum Beispiel wenn kein Server das Ziel mehr erreicht.

## Regelmäßige Jobs und Einstellungen

| Job             | Intervall                                  | Aufgabe                                                                                                                             |
| --------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `backup-runner` | `BILLING_BACKUPS_INTERVAL` (Standard 30 s) | Startet fällige Backups, verfolgt laufende Backups und Wiederherstellungen, wendet die Aufbewahrung an und meldet überfällige Pläne |

| Einstellung                    | Standard        | Bedeutung                                                                                |
| ------------------------------ | --------------- | ---------------------------------------------------------------------------------------- |
| `BILLING_BACKUPS_INTERVAL`     | `30000`         | Intervall des Workers (ms); Neustart erforderlich                                        |
| `BILLING_BACKUPS_CONCURRENCY`  | `5`             | Gleichzeitig kontaktierte Server                                                         |
| `BILLING_BACKUPS_TIMEZONE`     | `Europe/Berlin` | Zeitzone des Plans **Nightly**                                                           |
| `BILLING_BACKUPS_MAX_HOURS`    | `24`            | Längste Laufzeit eines Backups oder einer Wiederherstellung                              |
| `BILLING_BACKUPS_HISTORY_DAYS` | `90`            | Wie lange fehlgeschlagene und abgebrochene Läufe im Verlauf bleiben                      |
| `BILLING_BACKUPS_SAFETY_DAYS`  | `14`            | Wie lange vor einer Wiederherstellung erstellte Sicherheits-Backups auf dem Ziel bleiben |

Die Einstellungen stehen unter **Administration → Einstellungen → Add-ons → Backups**.

Ein Plan ist **überfällig**, wenn er doppelt so lange wie sein Intervall, mindestens einen Tag, kein verwendbares Backup hatte. Gesperrte Services werden erst wieder gesichert, wenn die Sperre aufgehoben ist.

## Node-Agent

Mit einem verbundenen [Node-Agent](./node-agent.md) läuft jeder Befehl über den Agent (Zwecke `backup-manager` und `backup-manager-setup` in dessen Aktionsverlauf), sonst über SSH.

## Sicherheit

- Backups werden auf dem Server mit einem zufälligen Passwort je Service verschlüsselt; der Speicheranbieter sieht nur verschlüsselte Daten, auch bei FTP-Zielen
- Zugangsdaten der Ziele und Verschlüsselungspasswörter sind verschlüsselt gespeichert, werden nie von der API zurückgegeben und erscheinen nie in Protokollen, Webhooks oder dem Aktionsverlauf
- Auf dem Server liegen Zugangsdaten nur im Arbeitsspeicher (`tmpfs`, nur root), solange ein Lauf sie benötigt
- Decabill verbindet sich nie selbst mit einem Ziel; Tests laufen auf dem eigenen Server des Kunden
- Kundenrouten erfordern, dass Service, Ziel oder Backup dem Kunden gehören (sonst 404); Admin-Routen erfordern ADMIN oder MANAGER und `backups:admin`
- Kunden können nur auf eigene Services wiederherstellen; Quelle und Ziel werden beide geprüft
- Ordner werden vor einer Wiederherstellung gegen Systempfade geprüft; Namen und Pfade werden maskiert und wörtlich übergeben
- Wer auf ein Ziel schreiben darf, kann die Backups dort auch löschen. Wo das wichtig ist, sollte ein Bucket mit Versionierung oder Object Lock verwendet werden. Siehe [DR-011](../security/accepted-risks.md#dr-011-backups-auf-speicher-des-kunden)

## Benachrichtigungen

| Ereignis                                            | Kanal                 | Wann                                                                                                       |
| --------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `backup.completed`                                  | Webhook               | Ein Backup wurde abgeschlossen (auch mit Hinweisen)                                                        |
| `backup.failed`                                     | Webhook, live, E-Mail | Ein Backup ist fehlgeschlagen                                                                              |
| `backup.overdue`                                    | Webhook, live, E-Mail | Ein Plan hatte länger als vorgesehen kein verwendbares Backup (einmalig)                                   |
| `backup_restore.completed`, `backup_restore.failed` | Webhook, live         | Eine Wiederherstellung wurde beendet                                                                       |
| `backup_target.missing`                             | Webhook, live         | Der Kunde hat kein Ziel, aber ein Service wartet darauf                                                    |
| `addon.action_performed`                            | Webhook               | Ein Benutzer hat ein Ziel, einen Plan, ein Backup oder eine Wiederherstellung geändert (Audit `backups.*`) |

E-Mails nutzen die Routing-Gruppe **Service** (siehe [E-Mail-Benachrichtigungen](./email-notifications.md)). Die [Aufgabenzentrale](./action-center.md) listet Services mit fehlgeschlagenen oder überfälligen Backups und Services ohne Ziel. Payloads enthalten nie Adressen, Zugangsdaten, Dateinamen oder Ausgaben eines Backups. Die Diagramme **Backup size**, **New data per backup** und **Backup duration** erscheinen im Abschnitt Monitoring des Service ([Service-Metriken](./service-metrics.md)).

## Verwandte Themen

- [Add-ons](./addons.md)
- [Container](./container-manager.md)
- [Application Store](./application-store.md)
- [Servicedetails](./service-details.md)
- [Akzeptierte Risiken](../security/accepted-risks.md)
