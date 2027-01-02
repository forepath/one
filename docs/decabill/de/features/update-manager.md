<!-- nav: Updates -->

# Updates

Eigenes Decabill-Add-on-Modul, das auf der Seite [Servicedetails](./service-details.md) die Systemupdates des Hosts eines Service verwaltet: ausstehende Updates und Sicherheitsupdates jedes gefundenen Paketmanagers (apt, dnf, snap, Flatpak, Homebrew), Upgrades, Installation und Entfernen von Paketen, zurückgehaltene Pakete, automatische Updates und Neustarts.

Das Add-on Updates ist ein **in sich geschlossener eigener Contributor**:

- **Backend** (`libs/domains/decabill/contributors/update-manager/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Repositories, Einstellungen, Sammel-Jobs und einer Stammdatei (`update-manager.contributor.ts`), die alles nennt, was sie beiträgt. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Jobs, Einstellungen, `getServiceSummary`).
- **Konsole** (`libs/domains/decabill/contributors/update-manager/console`): eine eigene Bibliothek mit der Stammdatei `update-manager.contributor-ui.ts`, dem Service-Tab, NgRx-Store, HTTP-Service, Typen und den Bezeichnungen seiner Einstellungen.

## Übersicht

| Aspekt           | Detail                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| Katalogschlüssel | `update-manager`                                                                                             |
| Modulschlüssel   | `update-manager`                                                                                             |
| Typ              | `module` (eigener Contributor)                                                                               |
| Service-Tab      | `id: update-manager`, Bezeichnung `Updates`, `order: 130`                                                    |
| Kompatibilität   | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (wie die eingebaute Bereitstellung) |
| Aktivierung      | Installiert die Werkzeuge im Hintergrund (siehe [Werkzeuge](#werkzeuge))                                     |
| Deaktivierung    | Lässt den Server unverändert, wie das Add-on Container (optionales Entfernen, siehe [Werkzeuge](#werkzeuge)) |
| Preis            | Mit Preis `0` angelegt; wie jedes Add-on durch die Administration konfigurierbar                             |

Das Add-on Updates ist ein **integriertes Add-on**: Decabill hält sein Katalog-Add-on in jedem Mandanten vor (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)). Es ist immer aktiv und nicht löschbar; Schlüssel, Implementierungstyp und Modulschlüssel stehen fest. Die Administration ordnet es wie jedes andere Add-on Tarifen zu.

### Konfigurationsfelder (Katalog-Standardwerte)

| Schlüssel                           | Standard   | Bedeutung                                                                                                   |
| ----------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------- |
| `UPDATES_DEFAULT_AUTOMATIC`         | `security` | Modus der automatischen Updates bei der ersten Installation der Werkzeuge (`off`, `security`, `all`)        |
| `UPDATES_UNINSTALL_ON_DEACTIVATION` | `false`    | `true`: Wird das Add-on von einem laufenden Service entfernt, werden auch die Werkzeuge vom Server entfernt |

`UPDATES_DEFAULT_AUTOMATIC` gilt nur, wenn Decabill auf dem Server noch nie automatische Updates gesetzt hat (Markierung `/etc/decabill/update-manager/automatic-updates`). Danach bleibt die Wahl der Kundschaft im Tab bestehen, auch bei einer Neuinstallation. Den Modus können Kunden schon bei der Bestellung wählen (Feld **Automatic updates**, vorbelegt mit der Vorgabe der Administration); ohne Auswahl liest Decabill die Vorgabe aus dem aktuellen Katalog-Add-on. `UPDATES_UNINSTALL_ON_DEACTIVATION` ist eine Einstellung der Administration und kommt immer aus dem aktuellen Katalog-Add-on, nie aus einer Bestellung. `UPDATES_UNINSTALL_ON_DEACTIVATION` akzeptiert `true`, `1` oder `yes` in beliebiger Schreibweise.

## Der Tab

| Bereich      | Inhalt                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linke Spalte | **Systemupdates**: Paketmanager (ausstehend, Sicherheitsupdates, aktuell) und nicht unterstützte Paketmanager auf dem Host (zypper, pacman, apk; nur lesend), darunter die **Update-Aufgaben** (neueste zuerst, laufende oben)                                                        |
| Paketmanager | Fakten (ausstehend, Sicherheit, zurückgehalten, Betriebssystem, Neustart, Werkzeuge), Tabelle **Ausstehende Updates** mit Mehrfachauswahl, **Zurückgehaltene Pakete** und beim Systempaketmanager (apt oder dnf) **Automatische Updates** und die **Letzten Paketvorgänge** des Hosts |
| Aufgabe      | Aktion, Paketmanager, Pakete, Status, Start, Ende, Exit-Code, wer sie gestartet hat, und ihre Ausgabe (live, solange sie läuft)                                                                                                                                                       |
| Hinweise     | **Neustart erforderlich** (mit den betroffenen Paketen) und **Werkzeuge nicht installiert** (mit **Installieren**) über dem Systempaketmanager                                                                                                                                        |

### Was jeder Paketmanager unterstützt

| Paketmanager | Upgrade | Nur Sicherheit | Installieren | Entfernen | Zurückhalten           |
| ------------ | ------- | -------------- | ------------ | --------- | ---------------------- |
| apt          | ja      | ja             | ja           | ja        | ja (`apt-mark hold`)   |
| dnf          | ja      | ja             | ja           | ja        | ja (`dnf versionlock`) |
| snap         | ja      | nein           | ja           | ja        | nein                   |
| Flatpak      | ja      | nein           | nein         | ja        | nein                   |
| Homebrew     | ja      | nein           | ja           | ja        | ja (`brew pin`)        |

Sicherheitsupdates: apt markiert Updates aus einer `-security`-Suite; dnf nutzt seine Sicherheitshinweise (`updateinfo`). Homebrew läuft als der Linux-Benutzer, dem sein Präfix gehört (`/home/linuxbrew/.linuxbrew` oder `~/.linuxbrew`), nie als root.

### Aufgaben

Jede Änderung läuft als **Aufgabe**: eine temporäre systemd-Unit auf dem Host (`decabill-update-manager-<id>`), die weiterläuft, wenn die SSH-Sitzung oder die Agent-Verbindung abreißt. Ihre Ausgabe landet in `/var/lib/decabill/update-manager/runs/` und erscheint live im Tab. Pro Service läuft immer nur eine Aufgabe. Paketänderungen halten die hostweite Paketsperre der Add-ons (`/run/decabill-pkg.lock`) und kollidieren so nie mit der Installation eines anderen Add-ons.

| Aufgabe                | Was passiert                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nach Updates suchen    | Aktualisiert die Paketlisten (`apt-get update`, `dnf makecache`, `flatpak update --appstream`, `brew update`)                                                             |
| Alle aktualisieren     | apt: `apt-get upgrade --with-new-pkgs` (entfernt nie Pakete); dnf: `dnf upgrade`; snap, Flatpak, Homebrew: ihr Upgrade                                                    |
| Nur Sicherheitsupdates | apt: nur Pakete aus `-security`-Suiten; dnf: `dnf upgrade --security`                                                                                                     |
| Auswahl aktualisieren  | Nur die ausgewählten Pakete                                                                                                                                               |
| Installieren/Entfernen | Pakete nach Namen (Dialog: Namen durch Leerzeichen, Kommas oder Zeilenumbrüche getrennt)                                                                                  |
| Zurückhalten/Freigeben | Zurückgehaltene Pakete erhalten keine Updates (auch keine Sicherheitsupdates), bis sie freigegeben werden                                                                 |
| Automatische Updates   | `off`, `security` oder `all` (siehe unten)                                                                                                                                |
| Neustart               | Startet den Server nach 15 Sekunden neu; nicht möglich, solange eine Aufgabe läuft oder eine Änderung des Add-ons [Netzwerk](./network-manager.md) auf Bestätigung wartet |

apt läuft ohne Rückfragen und behält geänderte Konfigurationsdateien (`--force-confold`); `needrestart` startet Dienste selbst neu. Jede apt-Aufgabe schließt zuerst einen unterbrochenen dpkg-Lauf ab (`dpkg --configure -a`), etwa nach einer abgebrochenen Aufgabe. Beim Aktualisieren von Sicherheitsupdates oder ausgewählten Paketen werden zurückgehaltene Pakete übersprungen (sie bleiben zurückgehalten). apt-Paketnamen werden nur verwendet, wenn es ein Paket mit genau diesem Namen gibt (keine Muster), und enden nie mit `-`. dnf-Installationen entfernen nie installierte Pakete (`allowerasing` aus).

**Geschützte Pakete** werden nie entfernt, weder per Namen noch als Abhängigkeit einer Entfernung noch durch Konflikte eines installierten oder aktualisierten Pakets (der Probelauf von apt wird vorher geprüft, z. B. würde `sysvinit-core` `systemd-sysv` entfernen): SSH-Server, systemd, die C-Bibliothek, der Paketmanager, `cloud-init`, Kernel und Bootloader, die Basis-Snaps, die Werkzeuge des Add-ons Updates sowie die Docker-Pakete oder ClamAV, solange das Add-on [Container](./container-manager.md) oder das Add-on [Antivirus](./antivirus.md) auf dem Service aktiv ist.

### Automatische Updates

| Modus      | apt (unattended-upgrades)                                                  | dnf (dnf-automatic)                    |
| ---------- | -------------------------------------------------------------------------- | -------------------------------------- |
| `off`      | `APT::Periodic::Unattended-Upgrade "0"`                                    | `dnf-automatic.timer` deaktiviert      |
| `security` | Nur das Sicherheitsarchiv der Distribution (`${distro_codename}-security`) | `upgrade_type = security`, Timer aktiv |
| `all`      | Alle eingerichteten Paketquellen (`origin=*`)                              | `upgrade_type = default`, Timer aktiv  |

Decabill schreibt eigene Dateien (`/etc/apt/apt.conf.d/21decabill-auto-upgrades` und `52decabill-unattended-upgrades`), statt die der Distribution zu ändern; bei dnf setzt es `upgrade_type` und `apply_updates = yes` in `/etc/dnf/automatic.conf`.

### Werkzeuge

| Schritt     | apt-Images            | dnf-Images (Rocky, Alma, CentOS Stream)                                                  |
| ----------- | --------------------- | ---------------------------------------------------------------------------------------- |
| Installiert | `unattended-upgrades` | `dnf-automatic`, `dnf-plugins-core` (needs-restarting), `python3-dnf-plugin-versionlock` |

Die Installation wartet auf cloud-init, hält die Paketsperre und installiert nur Fehlendes; Decabill merkt sich, was es installiert hat. Solange das Add-on aktiv ist, lassen sich die Werkzeuge nicht entfernen (weder im Tab noch über die API). Sie werden nur entfernt, wenn das Add-on vom Service entfernt wird und das Katalog-Add-on `UPDATES_UNINSTALL_ON_DEACTIVATION` gesetzt hat; dann entfernt Decabill nur diese Pakete und die eigenen Dateien; die Paketmanager und die Einstellung der Distribution für automatische Updates bleiben. Das Ende eines Abonnements ändert nichts auf dem Server (er wird gelöscht).

## REST-API

Setzt ein **aktives** Abonnement-Add-on mit `moduleKey: update-manager` und einen Server voraus, der über seinen Node-Agent oder per SSH erreichbar ist.

| Zielgruppe | Methode | Pfad (`/subscriptions/{subscriptionId}/items/{itemId}/update-manager/…`)        | Scope                  |
| ---------- | ------- | ------------------------------------------------------------------------------- | ---------------------- |
| Kundschaft | GET     | `overview` (live: Paketmanager, Updates, zurückgehalten, Neustart, Automatik)   | `system_updates:read`  |
| Kundschaft | GET     | `history` (Paketvorgänge des Hosts)                                             | `system_updates:read`  |
| Kundschaft | GET     | `runs`                                                                          | `system_updates:read`  |
| Kundschaft | GET     | `runs/{runId}` (mit Ausgabe; live, solange sie läuft)                           | `system_updates:read`  |
| Kundschaft | POST    | `refresh` (`manager` optional)                                                  | `system_updates:write` |
| Kundschaft | POST    | `upgrade` (`manager`, `scope: all\|security\|packages`, `packages`)             | `system_updates:write` |
| Kundschaft | POST    | `packages/install`, `packages/remove` (`manager`, `packages`)                   | `system_updates:write` |
| Kundschaft | POST    | `packages/hold` (`manager`, `packages`, `hold`)                                 | `system_updates:write` |
| Kundschaft | PUT     | `automatic-updates` (`mode`)                                                    | `system_updates:write` |
| Kundschaft | POST    | `reboot` (`confirm: true`)                                                      | `system_updates:write` |
| Kundschaft | POST    | `tooling/install`                                                               | `system_updates:write` |
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/update-manager/…` | `system_updates:admin` |

Schreibende Aufrufe antworten mit `202` und der neuen Aufgabe (`id`, `action`, `manager`, `packages`, `option`, `status`, `exitCode`, `initiator`, `startedAt`, `finishedAt`); `reboot` erwartet den Body `{ "confirm": true }` (sonst 400) und antwortet mit `{ scheduledAt }`; solange eine Änderung des Add-ons Netzwerk auf Bestätigung wartet, antwortet er mit `409`. Eine zweite Aufgabe, während eine läuft, ergibt `409`. Höchstens 200 Pakete pro Anfrage; die Namen müssen zum Namensformat des Paketmanagers passen.

Die Item-Details enthalten `addonSummaries['update-manager']` (`pendingCount`, `securityCount`, `rebootRequired`, `automaticUpdates`, `lastCheckedAt`) aus der letzten Prüfung.

## Periodische Jobs

| Job             | Intervall                                                    | Was er tut                                                                               |
| --------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `check-updates` | `BILLING_UPDATE_MANAGER_CHECK_INTERVAL` (Standard 6 Stunden) | Liest den Paketstatus jedes Service mit dem Add-on in `billing_update_manager_summaries` |
| `sync-runs`     | 1 Minute                                                     | Schließt Aufgaben ab, die auf ihrem Host geendet haben (Webhook einmal pro Aufgabe)      |

| Einstellung                                 | Standard   | Bedeutung                                                                            |
| ------------------------------------------- | ---------- | ------------------------------------------------------------------------------------ |
| `BILLING_UPDATE_MANAGER_CHECK_INTERVAL`     | `21600000` | Prüfintervall (ms); Neustart erforderlich                                            |
| `BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY`  | `3`        | Parallel geprüfte Server                                                             |
| `BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS` | `90`       | So lange bleiben abgeschlossene Aufgaben (Zeilen und Ausgabedateien auf den Servern) |

Die Einstellungen stehen unter **Administration → Einstellungen → Add-ons → Updates**. Die Prüfungen lesen nur die lokalen Paket-Caches; die Distributionen aktualisieren sie täglich selbst (`apt-daily.timer`, `dnf-makecache.timer`).

## Node-Agent

Mit verbundenem [Node-Agent](./node-agent.md) laufen alle Befehle des Add-ons Updates über den Agent (Zwecke `update-manager` und `update-manager-setup` im Aktionsverlauf des Agents), sonst per SSH.

## Sicherheit

- Kunden-Routen setzen den Besitz des Abonnements voraus; ohne Besitz antworten sie mit 404
- Admin-Routen setzen ADMIN oder MANAGER und `system_updates:admin` voraus
- Kunden-Routen antworten mit 403, solange der Service gesperrt ist; Admin-Routen bleiben verfügbar; der Prüf-Job überspringt gesperrte Services
- Paketnamen werden vor jedem Befehl gegen das Namensformat des Paketmanagers geprüft und gequotet; Aktionen, Umfänge und Modi stammen aus festen Listen
- Das Entfernen geschützter Pakete wird per Name und per Probelauf auf dem Host abgelehnt
- SSH-Ziele müssen literale IPv4-/IPv6-Adressen sein; Paketausgaben erscheinen nie in Webhooks

## Benachrichtigungen

| Ereignis                  | Kanal                  | Wann                                                                                            |
| ------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------- |
| `addon.action_performed`  | Webhook (keine E-Mail) | Eine Aufgabe wurde gestartet oder ein Neustart geplant (Audit `update_manager.<type>.<action>`) |
| `system_update.completed` | Webhook (keine E-Mail) | Eine Aufgabe wurde erfolgreich abgeschlossen                                                    |
| `system_update.failed`    | Webhook (keine E-Mail) | Eine Aufgabe ist fehlgeschlagen, ohne Ergebnis beendet (z. B. Neustart) oder zu lange gelaufen  |
| `addon.collection_failed` | Webhook (keine E-Mail) | Der Paketstatus konnte nicht gelesen werden, oder die Einrichtung der Werkzeuge schlug fehl     |

`system_update.*` enthält `subscriptionId`, `itemId`, `runId`, `addonKey`, `moduleKey`, `action`, `manager`, `packageCount` und `exitCode` (nie Paketausgaben). Siehe [Webhooks](./webhooks.md).

## Verwandte Themen

- [Add-ons](./addons.md)
- [Container](./container-manager.md)
- [Servicedetails](./service-details.md)
- [Node-Agent](./node-agent.md)
