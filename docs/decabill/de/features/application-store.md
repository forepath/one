<!-- nav: Application Store -->

# Application Store

Mitgeliefertes Decabill-Add-on-Modul, das **fertige Anwendungen** auf den Servern eines Kunden installiert: Open-Source-Software wie WordPress, Nextcloud oder PostgreSQL, Laufzeitumgebungen und Frameworks für eigenen Code sowie Decabill und Agenstra selbst. Jede Anwendung ist ein Docker-Compose-Projekt mit einem Manifest, das Decabill sagt, welche Einstellungen abgefragt, welche Geheimnisse erzeugt, welche Ports und Hostnamen veröffentlicht werden und welche anderen Anwendungen sie nutzen kann. Die Vorlagen kommen aus **signierten Git-Repositories**; Decabill prüft sie, bevor etwas angeboten wird.

Kunden öffnen die Bereiche **Application Store** und **Anwendungen** im Tab **Module** des Dashboards; jeder Dienst zeigt auf der Seite [Service-Details](./service-details.md) einen Tab **Anwendungen**. Admins finden den Store, alle Installationen und die **Vorlagen-Repositories** im Bereich **Erweiterungen** der Seitenleiste.

Der Application Store ist ein **eigenständiger mitgelieferter Contributor**:

- **Backend** (`contributors/application-store`): Nest-Modul mit Controllern, Services, Entities, Repositories, Einstellungen und der Add-on-Moduldefinition. Bereitstellungen laufen über die interne Modul-API des Add-ons [Container](./container-manager.md#verwaltete-projekte), Hostnamen über das Add-on [DNS](./dns-manager.md) und Firewall-Freigaben über das Add-on [Netzwerk](./network-manager.md).
- **Gemeinsame Formatbibliothek** (`libs/domains/decabill/shared/util-app-store`): Manifest-Schema, Wertausdrücke, `.env`-Erzeugung, Richtlinienprüfung und Compose-Renderer (browsertauglich, vom Billing Manager und von der Konsole genutzt).
- **Konsole** (`contributors/application-store`): Service-Tab, Store, Seiten für Installationen und Repositories, Installationsassistent, Beschriftungen der Einstellungen und Benachrichtigungen. Der erweiterte Modus übergibt Entwürfe über eine neutrale Übergabe an das Add-on Container; außerhalb des Ordners kennt niemand den Store.

## Überblick

| Aspekt           | Detail                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `application-store`                                                                                                                                                                                     |
| Modulschlüssel   | `application-store`                                                                                                                                                                                     |
| Typ              | `module` (mitgelieferter Contributor), integriertes Add-on (immer im Katalog, nicht löschbar)                                                                                                           |
| Benötigte Module | `container-manager` (Installationen sind Compose-Projekte des Add-ons Container) und `network-manager` (Adressen des Servers, Firewall-Freigaben öffentlicher Ports) (`requiredModules`)                |
| Optionale Module | `dns-manager` (Hostnamen des Add-ons DNS) (`optionalModules`: nie automatisch gewählt, der Store nutzt ihn, wenn er aktiv ist)                                                                          |
| Service-Tab      | `id: application-store`, Beschriftung `Applications`, `order: 105`                                                                                                                                      |
| Navigation       | Kunde: `application-store` (Store), `applications` (eigene Installationen). Admin: `application-store` (Katalog mit Richtlinienbefunden), `applications` (alle Installationen), `template-repositories` |
| Betriebssystem   | Ubuntu 22.04 und neuer, Debian 12 und neuer, Rocky Linux, AlmaLinux und CentOS Stream 9 und neuer (eine Vorlage kann das mit `compatibleOsImages` einschränken)                                         |
| Entfernen        | Abgelehnt, solange Anwendungen installiert sind (`APP_STORE_DEPENDENCY_IN_USE`); der gemeinsame Ingress allein wird mit dem Add-on entfernt                                                             |

## Ablauf

1. **Repositories.** Der Job `sync-application-store` ruft jedes aktivierte Repository ab (flacher Git-Klon über SSH oder https), prüft die Signatur von `index.yaml` mit den konfigurierten öffentlichen Schlüsseln, prüft jede Datei gegen ihren sha256 im Index, liest jedes Manifest und führt die Richtlinienprüfung aus. Versionen, die die Prüfung nicht bestehen, werden angezeigt, können aber nicht installiert werden. Schlägt ein Abruf fehl, bleibt der zuletzt verifizierte Index in Gebrauch; ein Index, der älter ist als der gespeicherte, wird abgelehnt (Schutz vor Rollback, Rückzüge bleiben wirksam). Wird der Schlüssel, der den gespeicherten Index signiert hat, aus den vertrauenswürdigen Schlüsseln entfernt, werden die gespeicherten Vorlagen verworfen (installierte Anwendungen laufen weiter). Ein Repository, das dauerhaft fehlschlägt, löst `app_repository.sync_failed` einmal aus, nicht bei jeder Aktualisierung.
2. **Installation.** Der Assistent fragt nach Anwendung (Karten mit den Symbolen der Anwendungen, durchsuchbar und nach Kategorie filterbar) und Version, Dienst und Name (ein freier Name `adjektiv-tier` wird vorgeschlagen; ohne Namen erzeugt der Server einen), den Einstellungen (die `.env`-Einträge der Vorlage; erzeugte Geheimnisse und erweiterte Felder sind eingeklappt) und dem Zugriff (Hostnamen, Ports, Abhängigkeiten, Netzwerke). Die Anfrage wird vollständig geprüft (Werte, Ports, Hostnamen, Abhängigkeiten, Betriebssystem) und die erzeugten Geheimnisse werden festgelegt; dann wird die Installation eingereiht.
3. **Ausführung.** Der Job `reconcile-application-store` (und sofort die Anfrage selbst) arbeitet die Warteschlange ab, ein Vorgang pro Dienst zur Zeit: Vorbereitungen des Hosts, der gemeinsame Ingress, wenn HTTP gebraucht wird, Prüfungen auf dem Host (Portkonflikte, Adressen, Netzwerke), DNS-Einträge, die Bereitstellung als verwaltetes Projekt des Add-ons Container (`/opt/compose/as-<name>`), Firewall-Freigaben und das Warten auf die Container. Updates führen die Update-Schritte der Vorlage aus und stellen die vorherige Version wieder her, wenn die Bereitstellung fehlschlägt.
4. **Status.** Der Job `collect-application-store` prüft die Container jeder Installation (`running`, `degraded`, `stopped`). Einmalige Services einer Vorlage (`restart: "no"`, zum Beispiel ein Einrichtungsschritt) gelten als erledigt, sobald sie mit Exit-Code 0 enden. Nach einer Bereitstellung wartet der Store bis zu fünf Minuten auf Container, die noch starten; eine Anwendung, die länger braucht, zeigt **Braucht Aufmerksamkeit**, bis die nächste Statusprüfung sie als laufend erkennt.

### Gemeinsamer Ingress

Anwendungen mit HTTP-Endpunkten werden über eine **Traefik**-Installation pro Dienst über HTTPS veröffentlicht (`ingress`, eine Systemanwendung des Repositorys mit `role: ingress`). Der Store installiert sie vor der ersten HTTP-Anwendung. Sie lauscht auf den Ports 80 und 443, leitet HTTP auf HTTPS um und holt Let's-Encrypt-Zertifikate (HTTP-01; Kontakt ist `LETS_ENCRYPT_EMAIL` der Plattform). Geroutet werden nur Container des Stores. Sind die Ports 80 oder 443 auf dem Server belegt (z. B. durch das nginx eines integrierten Stacks), wird der Ingress mit einer klaren Meldung abgelehnt.

### Hostnamen

Jeder HTTP-Endpunkt nutzt eines von:

- **Dem Hostnamen des Dienstes** (`<hostname>.<zone>`): eine Anwendung pro Dienst.
- **Einer zufälligen Adresse**: ein erzeugter Name wie `calm-otter-7jrxg.<zone>` in der Hostnamen-Zone der Plattform, reserviert wie die Hostnamen von Diensten (`billing_reserved_hostnames`, Eigentümer `application-store`, damit ihn kein Dienst, keine andere Anwendung und keine Subdomain des Add-ons DNS erhält), mit A-Eintrag auf den Server. Die Adresse wird bei der Installation vergeben, bei Änderungen und Updates beibehalten und mit ihrem Eintrag freigegeben, wenn sich der Endpunkt ändert oder die Anwendung entfernt wird (auch beim Abbau des Abonnements). Setzt eine nutzbare Hostnamen-Zone und eine öffentliche IPv4-Adresse des Servers voraus; im erweiterten Modus nicht verfügbar.
- **Einer Domain des Add-ons DNS**: ein Eintragsname in einer beschreibbaren Domain des Dienstes: Subdomains von Plattform-Zonen ebenso wie eigene Zonen des Kunden (der Assistent zeigt, welche es ist und ob eine eigene Zone schon delegiert ist). Der Store legt einen verwalteten A-Eintrag an (im Add-on DNS schreibgeschützt) und entfernt ihn mit der Installation.
- **Einem eigenen Hostnamen**: Der Kunde richtet dessen A-Eintrag auf den Server; das Zertifikat wird ausgestellt, sobald er auflöst.

### Ports

Jeder Port einer Vorlage wird wie gewählt veröffentlicht: **privat** (nur das Projektnetz), **nur dieser Server** (`127.0.0.1`), **eine Adresse** des Servers oder **öffentlich**. Die Adressen kommen vom Add-on Netzwerk (globale Adressen der Schnittstellen des Servers, Interconnect, privat und öffentlich; Container-Bridges ausgenommen); eine öffentliche Adresse wird nur angeboten und angenommen, wenn die Vorlage den Port auch öffentlich anbietet. Adressen, die nicht auf dem Server liegen, werden abgelehnt: Docker kann sie nicht binden. Host-Ports werden gegen andere Installationen und die offenen Sockets des Servers geprüft; 22, 80 und 443 sind reserviert. TCP und UDP sind getrennt: Eine Anwendung kann dieselbe Nummer für beide verwenden. Ein Portbereich, zum Beispiel für Telefonie, ist ein Eintrag und behält seine Nummern. Öffentliche Ports erhalten eine verwaltete Firewall-Freigabe des Add-ons Netzwerk für ihr Protokoll. Docker veröffentlicht Ports selbst (siehe [Sicherheit](#sicherheit)). Eine Vorlage kann einen Bereich aufeinanderfolgender Ports als einen Eintrag veröffentlichen (Medienports einer Telefonanlage); ein Bereich behält seine Nummern, und die Firewall-Freigabe umfasst ihn mit seinem Protokoll (TCP oder UDP). Ein Port, den eine andere Anwendung oder ein anderes Add-on auf dem Server nutzt (zum Beispiel eine Verbindung von Interconnect), wird abgelehnt, bevor etwas installiert wird. Ein belegter Port wird nur bei einer echten Überschneidung abgelehnt: Eine einzelne Adresse kollidiert nicht mit Diensten auf anderen Adressen (zum Beispiel dem Resolver von Ubuntu auf `127.0.0.53`, Port 53).

### Netzwerke

Vorlagen, die es erlauben, können zusätzlich bestehenden Docker-Netzwerken des Servers beitreten (z. B. einem Netzwerk eines eigenen Container-Projekts). Der Assistent listet die Netzwerke, die das Add-on Container meldet; die eigenen Netzwerke von Docker (`bridge`, `host`, `none`), das Netzwerk des gemeinsamen Ingress und Netzwerke, die ein Add-on verwaltet (z. B. andere Installationen; Abhängigkeiten haben eine eigene Bindung), werden nicht angeboten und vom Server abgelehnt. Einem Netzwerk, das es nicht gibt, kann nicht beigetreten werden: Docker Compose lehnt externe Netzwerke ab, die es nicht findet. Adressen und Netzwerke, die eine Installation bereits nutzt, bleiben bei Änderungen erhalten, auch wenn sie in dem Moment nicht gelesen werden können (`GET .../application-store/host-options`).

### Abhängigkeiten

Eine Vorlage kann eine andere Anwendung nutzen: in der eigenen Compose-Datei enthalten (z. B. das PostgreSQL von Decabill) oder eine installierte Anwendung desselben Dienstes (z. B. die Anwendung PostgreSQL). Bei einer installierten werden die enthaltenen Services und Volumes entfernt, die Services treten dem Netz des anderen Projekts bei, und die Werte kommen aus dessen Ausgaben (`${dep.postgres.PASSWORD}`). Eine Anwendung, die andere nutzen, kann nicht entfernt werden.

### Erweiterter Modus

**Im Add-on Container anpassen** erzeugt dieselbe Auswahl als **losgelöstes** Compose-Projekt und öffnet den Editor für neue Projekte des Add-ons Container, vorausgefüllt mit Compose-Datei und `.env` (erzeugte Geheimnisse eingeschlossen). Nach dem Speichern ist es ein normales Projekt des Add-ons Container: Der Store verwaltet und aktualisiert es nicht; die Vorlage, aus der es stammt, wird zur Information angezeigt (`origin`). Für losgelöste Projekte werden keine DNS-Einträge angelegt.

### Anderswo schreibgeschützt

Der Store besitzt, was er anlegt:

| Ressource                                     | Wo        | Kennzeichnung                                                                                    |
| --------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------ |
| Compose-Projekt                               | Container | `owner_module` / `owner_ref` und die Labels `io.decabill.owner` / `io.decabill.owner-ref`        |
| Container, Volumes und Netzwerke des Projekts | Container | Eigentümer-Labels, vor jeder Änderung auf dem Host geprüft (`CONTAINER_MANAGER_OWNED_BY_MODULE`) |
| DNS-Einträge                                  | DNS       | `billing_dns_owned_records` (`DNS_RECORD_OWNED_BY_MODULE`)                                       |
| Firewall-Regeln                               | Netzwerk  | Verwaltete Regeln (`owner_module = application-store`)                                           |

Im Add-on Container gespeicherte Compose-Dateien dürfen die Labels `io.decabill.owner` nicht setzen.

## Vorlagen-Repositories

Das Standard-Repository folgt den Einstellungen (`BILLING_APP_STORE_REPOSITORY_URL`, `BILLING_APP_STORE_REPOSITORY_REF`, Standard `https://github.com/forepath/application-templates.git` auf `main`). Mit `BILLING_APP_STORE_SSH_PRIVATE_KEY` (nur Umgebung) klont Decabill zuerst über SSH (`git@host:pfad`, die veröffentlichten Host-Schlüssel von GitHub plus `BILLING_APP_STORE_SSH_KNOWN_HOSTS`) und weicht auf https aus. Das Standard-Repository ist **vertrauenswürdig**: Seine Vorlagen dürfen einige Prüfregeln mit Begründung aufheben (z. B. den Docker-Socket des Agenstra Workers).

Admins fügen weitere Repositories unter **Administration → Vorlagen-Repositories** hinzu (URL, Branch oder Tag, öffentliche Ed25519-Schlüssel). Hinzugefügte Repositories sind nicht vertrauenswürdig. Ein Repository ohne Schlüssel wird nie abgerufen (`untrusted`).

**Öffentliche Liste.** `GET /contributor/addon/application-store/public-apps` listet Anwendungen ohne Anmeldung auf, zum Beispiel für die Anwendungsseite einer Website. Das offizielle Repository wird standardmäßig aufgelistet. Andere Repositorys, auch ein Standard-Repository mit anderer URL, nicht: Schalten Sie die Liste pro Repository ein oder aus (**Anwendungen öffentlich auflisten**) und wählen Sie bei Bedarf die gezeigten Anwendungen. Die Liste enthält Name, Titel, Kurzbeschreibung, Kategorien, Lizenz, Homepage, Upstream-Version und Icon; Systemanwendungen, abgekündigte und nicht installierbare Anwendungen fehlen, Angaben zum Repository werden nie gezeigt. Jeder Mandant hat seine eigene Liste.

### Signatur

`index.yaml` listet jede Anwendung, Version und Datei mit ihrem sha256 und ist mit Ed25519 signiert (`index.yaml.sig`, Base64 über die rohen Bytes). Decabill vertraut nur den konfigurierten Schlüsseln (Einstellung `BILLING_APP_STORE_PUBLIC_KEYS` für das Standard-Repository oder die Schlüssel des Repository-Eintrags); Schlüssel im Repository selbst gelten nie als vertrauenswürdig. Decabill liefert den öffentlichen Schlüssel der offiziellen forepath-Vorlagen als Standardwert dieser Einstellung mit. Die CI des Repositorys erstellt und signiert den Index mit einem geheimen Schlüssel.

### Vorlagenformat

```
apps/<app>/app.yaml             Titel, Zusammenfassung, Kategorien, Lizenz (SPDX), Website, Quellcode, Rolle (app | ingress)
apps/<app>/icon.svg             optionales Symbol (nur als Bild ausgeliefert)
apps/<app>/<version>/           manifest.yaml, compose.yaml, README.md, README.de.md
```

Jede Version hat ihren eigenen Ordner (Vorlagenversion, semver) neben der Version der Anwendung (`appVersion`). Das Manifest deklariert:

- `env`: die `.env`-Einträge mit Typ (`string`, `password`, `text`, `integer`, `boolean`, `enum`, `email`, `url`, `hostname`), `default`, berechnetem `value`, zufälligem `generate` (`alnum`, `hex`, `base64url`, `safe`), `secret`, `editable` (`always`, `advanced`, `never`), Prüfregeln und `when`-Bedingungen
- `ports` (`count` veröffentlicht einen Bereich von bis zu 200 aufeinanderfolgenden Ports als einen Eintrag), `http`, `dependencies` (enthaltene Services und `provides`), `outputs`
- `requires.modules` (`dns-manager`, `network-manager`, `interconnect`) und `requires.host` (`vm-max-map-count`, `gvisor`)
- `updates.from` (Versionen, die darauf aktualisieren dürfen) und `updates.steps` (Befehle vor oder nach der Bereitstellung)
- `compatibleOsImages`, `resources`, `channel`, `deprecated`

Werte können `${env.KEY}`, `${install.project}`, `${service.fqdn}`, `${http.<name>.url}`, `${port.<name>.hostPort}`, `${host.<service>}`, `${dep.<name>.<KEY>}` und `${platform.acmeEmail}` verwenden; es gibt keine Funktionen und keinen Code. Decabill schreibt die Werte in einfachen Anführungszeichen in die `.env` (Docker Compose liest sie wörtlich) und ergänzt Ports, Traefik-Labels, Eigentümer-Labels, Netzwerk-Aliase und Netzwerke selbst im Compose-Baum, sodass ein Wert nie Struktur einschleusen kann.

### Richtlinienprüfung

Eine Version ist nur installierbar, wenn ihre Compose-Datei die Prüfung besteht: Images mit Versions-Tag (Digest empfohlen), kein `build`, `ports`, `container_name`, `extends`, `profiles`, `links`, `volumes_from` oder `cgroup_parent`, keine privilegierten Container, Host-Namespaces, Host-Geräte, zusätzlichen Capabilities, Host-Pfade oder Docker-Socket (vertrauenswürdige Repositories dürfen Ausnahmen mit Begründung deklarieren), keine externen Netzwerke und Volumes oder solche mit festem Namen, keine `configs` / `secrets` aus Dateien, keine Labels `io.decabill.*` oder `traefik.*`, jede `${VAR}` im Manifest deklariert und nur in `environment`, `command`, `entrypoint`, `healthcheck` oder dem `content` von Konfigurationen verwendet (Compose setzt Variablen ein, bevor ein Schlüssel wirkt; alle anderen Schlüssel müssen wörtlich angegeben sein) und eine OSI-anerkannte Lizenz (Source-available-Lizenzen wie SSPL, BUSL, Elastic License oder die Sustainable Use License werden abgelehnt).

## Offizieller Katalog

Das offizielle Repository bietet rund 100 Anwendungen. Der Filter des Stores und der erste Schritt des Assistenten grenzen sie nach Kategorie ein; Kategorien, die die Konsole nicht kennt (andere Repositories), erscheinen mit ihrer ID.

| Bereich                         | Anwendungen                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Websites, Shops, Lernen         | WordPress, Joomla, Drupal, Ghost, MediaWiki, PrestaShop, Moodle, statische Website                                                                      |
| Dateien und Wissen              | Nextcloud, Paperless-ngx, BookStack, Wiki.js, HedgeDoc, Etherpad                                                                                        |
| Unternehmen und Support         | Odoo Community, ERPNext, Dolibarr, EspoCRM, Kimai, InvoiceShelf, Zammad, Chatwoot, OpenProject, Redmine, Vikunja, Decabill                              |
| IT und Sicherheit               | NetBox, Snipe-IT, GLPI, Passbolt, Vaultwarden, OpenBao, Keycloak                                                                                        |
| Überwachung                     | Uptime Kuma, Zabbix, Prometheus, Grafana, Healthchecks                                                                                                  |
| Marketing und Statistik         | Matomo, Umami, Metabase, listmonk, Mautic                                                                                                               |
| Kommunikation                   | Matrix (Synapse und Element), ntfy                                                                                                                      |
| Medien und Persönliches         | Immich, Jellyfin, FreshRSS, Actual Budget, SearXNG                                                                                                      |
| Entwicklung und Automatisierung | Forgejo, Gitea, Jenkins, Node-RED, code-server, Adminer, phpMyAdmin, Ollama, Agenstra                                                                   |
| Telefonie, VPN und Netzwerke    | MikoPBX, WireGuard Easy, Headscale, FRRouting, LibreNMS, Technitium DNS Server, AdGuard Home, Pi-hole                                                   |
| Daten und Nachrichten           | PostgreSQL, MariaDB, MySQL, CouchDB, ClickHouse, InfluxDB, Valkey, OpenSearch, Typesense, Qdrant, Garage, Kafka, RabbitMQ, NATS, Mosquitto              |
| Sprachen und Frameworks         | Node.js, Next.js, Nuxt, NestJS, Angular, Vite, Python, Django, FastAPI, Flask, PHP, Laravel, Symfony, Java und Kotlin, Spring Boot, Ktor, Ruby on Rails |

Gelistet wird nur Software unter einer OSI-anerkannten Lizenz. Die README jeder Vorlage beschreibt, was der erste Start tut, welche Daten wo erhalten bleiben und welche Lizenz gilt.

### Sprachen und Frameworks

Diese Vorlagen führen eigenen Code des Kunden aus:

- **Quelle:** die https-Adresse eines Git-Repositorys (mit Zugriffstoken für ein privates) oder ein lauffähiges Startprojekt, wenn keines angegeben ist.
- **Eine erneute Bereitstellung** holt den neuesten Stand des Branches, installiert die Abhängigkeiten, baut und startet das Projekt. Das Zugriffstoken steht nur dem einmaligen Service `source` zur Verfügung, nie der Anwendung.
- **Was erhalten bleibt:** Code, Abhängigkeiten, Builds und Uploads liegen im Volume `app`, die Git-Daten in `repository`. Auf dem Server geänderte Dateien bleiben erhalten; widersprechen sie dem Repository, gilt der lokale Stand, und das Protokoll des Containers `source` weist darauf hin.
- **Datenbanken:** Django, Laravel, Symfony, Spring Boot und Ruby on Rails bringen PostgreSQL mit oder nutzen eine installierte.

Die Version der Sprache gehört zur Version der Vorlage; eine neue Hauptversion einer Sprache erscheint als neue Vorlagenversion.

## Einstellungen

Die Einstellungen stehen unter **Administration → Einstellungen → Add-ons → Application Store**.

| Einstellung                                       | Standard                                                 | Bedeutung                                                                                                     |
| ------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `BILLING_APP_STORE_REPOSITORY_URL`                | `https://github.com/forepath/application-templates.git`  | Standard-Vorlagen-Repository (https oder SSH)                                                                 |
| `BILLING_APP_STORE_REPOSITORY_REF`                | `main`                                                   | Branch oder Tag des Standard-Repositorys                                                                      |
| `BILLING_APP_STORE_PUBLIC_KEYS`                   | Schlüssel der offiziellen Vorlagen (`keys/official.pub`) | Öffentliche Ed25519-Schlüssel (PEM) des Standard-Repositorys; für eigene Vorlagen ersetzen, leer = kein Abruf |
| `BILLING_APP_STORE_REFRESH_MINUTES`               | `360`                                                    | Aktualisierung der Repositories (5 bis 10080)                                                                 |
| `BILLING_APP_STORE_RECONCILE_INTERVAL`            | `30000`                                                  | Intervall der Warteschlange in ms, wenn keine Anfrage einen Vorgang gestartet hat (Neustart)                  |
| `BILLING_APP_STORE_COLLECT_INTERVAL`              | `300000`                                                 | Intervall des Installationsstatus in ms (Neustart)                                                            |
| `BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE` | `25`                                                     | Höchstzahl an Anwendungen pro Dienst (gemeinsamer Ingress eingeschlossen)                                     |
| `BILLING_APP_STORE_ALLOW_INSECURE_SOURCES`        | `false`                                                  | Nur Entwicklung: http- und Repository-URLs in privaten Netzen                                                 |

Nur Umgebung: `BILLING_APP_STORE_SSH_PRIVATE_KEY` (SSH-Schlüssel für Klone, `\n`-Escapes erlaubt) und `BILLING_APP_STORE_SSH_KNOWN_HOSTS` (known_hosts-Zeilen anderer SSH-Hosts).

## API, Scopes und Ereignisse

- Kunde: `GET|POST /subscriptions/{subscriptionId}/items/{itemId}/application-store[/installations...]` und `GET /contributor/addon/application-store/{catalog,targets,installations}`; Scopes `applications:read` (Katalog, Installationen, Status) und `applications:write` (installieren, ändern, aktualisieren, neu bereitstellen, entfernen, Geheimnisse anzeigen, Vorschau).
- Admin: dieselben Service-Routen unter `/admin/billing/...` und `/admin/billing/contributor/addon/application-store/{catalog,installations,repositories}`; Scope `applications:admin`.
- Öffentlich: `GET /contributor/addon/application-store/public-apps` (30 Anfragen pro Minute und Client), nur für Repositories mit eingeschalteter öffentlicher Liste.
- Webhooks (nur IDs, Namen, Versionen und Status): `app_installation.installed`, `app_installation.updated`, `app_installation.uninstalled`, `app_installation.failed`, `app_installation.taken_down`, `app_repository.synced`, `app_repository.sync_failed`.
- In-App-Benachrichtigungen für Installationen (Kunde) und fehlgeschlagene Repository-Abrufe (Mitarbeitende); eine E-Mail bei fehlgeschlagenen Vorgängen (Routing-Gruppe **Service**); das Action Center listet Dienste mit fehlerhaften Anwendungen.
- Fehler: `APP_STORE_INVALID_VALUES` (mit `issues`), `APP_STORE_TEMPLATE_NOT_INSTALLABLE`, `APP_STORE_NAME_TAKEN`, `APP_STORE_INSTALLATION_BUSY`, `APP_STORE_DEPENDENCY_IN_USE`, `APP_STORE_UPDATE_NOT_ALLOWED`, `APP_STORE_CONFIRM_NAME`.

## Daten und Geheimnisse

Werte des Kunden, erzeugte Geheimnisse, Ausgaben und die erzeugten Dateien werden AES-256-GCM-verschlüsselt gespeichert (`billing_app_store_installations`); die vorherige Fassung bleibt für die automatische Wiederherstellung nach fehlgeschlagenen Updates erhalten. Die Konsole maskiert Geheimnisse, bis sie angezeigt werden (Schreib-Scope). Webhooks, Logs und das Audit-Protokoll enthalten nie Werte. Repository-Caches enthalten nur den verifizierten Index und die Dateien; Zugangsdaten werden nicht gespeichert.

## Sicherheit

- **Vertrauen:** Nur Repositories mit konfigurierten Ed25519-Schlüsseln werden abgerufen; die Signatur des Index wird vor dem Lesen geprüft und jede Datei gegen ihren sha256; ältere Indizes werden abgelehnt. Schlüssel im Repository gelten nie von sich aus als vertrauenswürdig. Ein kompromittierter Signaturschlüssel eines vertrauenswürdigen Repositorys oder eine bösartige Vorlage daraus könnte trotzdem Container mit den Regeln bereitstellen, die dieses Repository aufheben darf (der gemeinsame Ingress und der Agenstra Worker binden den Docker-Socket ein).
- **Vorlagen:** Die Richtlinienprüfung lehnt privilegierte Container, Host-Namespaces, Geräte, zusätzliche Capabilities, Host-Pfade, den Docker-Socket, nicht festgelegte Images, Konfigurationen aus Dateien, reservierte Labels, nicht deklarierte Variablen, Variablen in wörtlich zu prüfenden Schlüsseln und Source-available-Lizenzen ab; nur vertrauenswürdige Repositories dürfen einige Regeln aufheben, jeweils mit Begründung. Werte stehen in einfachen Anführungszeichen in der `.env`; Struktur wird nur im gelesenen Compose-Baum ergänzt. Prüfungen per `pattern` der Vorlage laufen auf dem Server mit Zeitlimit; ein Muster mit katastrophalem Backtracking lässt nur den Wert durchfallen.
- **Images:** Anwendungen laufen aus Container-Images ihrer Herausgeber. Für Inhalt und Sicherheit eines Images ist dessen Herausgeber verantwortlich; die Richtlinienprüfung betrachtet die Vorlage, nicht die Software in den Images. Der Store und der Installationsassistent zeigen diesen Hinweis an.
- **Ports:** Ports sind standardmäßig privat; 22, 80 und 443 sind für SSH und den Ingress reserviert. Docker veröffentlicht **öffentliche** Ports selbst (iptables), unabhängig von den Firewall-Regeln des Add-ons Netzwerk auf dem Host: Bevorzugen Sie für Datenbanken "Nur dieser Server" oder eine private Adresse und nutzen Sie Provider-Firewalls als äußere Schicht.
- **Abruf:** flache Klone ohne Submodule, Hooks, symbolische Links oder lokale Transporte, festgelegte SSH-Host-Schlüssel, Größenbegrenzungen, nur https oder SSH (http und private Adressen nur mit `BILLING_APP_STORE_ALLOW_INSECURE_SOURCES` in der Entwicklung). Hostnamen von Repositories werden vor dem Aufruf von `git` auf öffentliche Adressen geprüft; `git` löst sie erneut auf.
- **Geheimnisse:** verschlüsselt gespeichert, in der Konsole maskiert, bis sie angezeigt werden (Schreib-Scope), nie in Webhooks, Logs oder dem Audit-Protokoll.
- **Empfehlungen:** Den Signaturschlüssel nur in CI-Secrets halten und bei Verdacht austauschen; Repositories Dritter nur nach Prüfung hinzufügen (sie gelten nie als vertrauenswürdig); `app_installation.failed` und `app_repository.sync_failed` überwachen.

## Verhältnis zu den integrierten Stacks

Die integrierten Cloud-Init-Stacks (Decabill, Agenstra Controller und Manager) bleiben unverändert. Das offizielle Repository bietet dieselbe Software als Store-Anwendungen an (`decabill`, `agenstra-controller`, `agenstra-manager`), mit erzeugten Datenbankpasswörtern, passwortgeschütztem Valkey und den APIs hinter dem gemeinsamen Ingress statt veröffentlichter Ports.
