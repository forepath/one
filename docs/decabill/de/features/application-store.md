<!-- nav: Application Store -->

# Application Store

Mitgeliefertes Decabill-Add-on-Modul, das **fertige Anwendungen** auf den Servern eines Kunden installiert: Open-Source-Software wie WordPress, Nextcloud oder PostgreSQL, Laufzeitumgebungen und Frameworks für eigenen Code sowie Decabill und Agenstra selbst. Jede Anwendung ist ein Docker-Compose-Projekt mit einem Manifest, das Decabill sagt, welche Einstellungen abgefragt, welche Geheimnisse erzeugt, welche Ports und Hostnamen veröffentlicht werden und welche anderen Anwendungen sie nutzen kann. Die Vorlagen kommen aus **signierten Git-Repositories**; Decabill prüft sie, bevor etwas angeboten wird.

Kunden öffnen die Bereiche **Application Store** und **Anwendungen** im Tab **Module** des Dashboards; jeder Dienst zeigt auf der Seite [Service-Details](./service-details.md) einen Tab **Anwendungen**. Admins finden den Store, alle Installationen und die **Vorlagen-Repositories** im Bereich **Erweiterungen** der Seitenleiste.

Der Application Store ist ein **eigenständiger mitgelieferter Contributor**:

- **Backend** (`libs/domains/decabill/contributors/application-store/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Repositories, Einstellungen, Jobs und einer Stammdatei (`application-store.contributor.ts`), die alles angibt, was sie beisteuert. Bereitstellungen laufen über die interne Modul-API des Add-ons [Container](./container-manager.md#verwaltete-projekte), Hostnamen über das Add-on [DNS](./dns-manager.md) und Firewall-Freigaben über das Add-on [Netzwerk](./network-manager.md).
- **Gemeinsame Formatbibliothek** (`libs/domains/decabill/shared/util-app-store`): Manifest-Schema, Wertausdrücke, `.env`-Erzeugung, Richtlinienprüfung und Compose-Renderer (browsertauglich, vom Billing Manager und von der Konsole genutzt).
- **API** (`libs/domains/decabill/contributors/application-store/api`): die Schnittstelle `ApplicationStoreApi` hinter dem Token `APPLICATION_STORE_API`, die andere Add-ons nutzen.
- **Konsole** (`libs/domains/decabill/contributors/application-store/console`): eine eigene Bibliothek mit der Stammdatei `application-store.contributor-ui.ts`, Service-Tab, Store, Seiten für Installationen und Repositories, Installationsassistent, Beschriftungen der Einstellungen und Benachrichtigungen. Der erweiterte Modus übergibt Entwürfe an den Konsolenteil des Add-ons Container (`CONTAINER_MANAGER_CONSOLE`); außerhalb der Bibliothek kennt niemand den Store.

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

### Ressourcenlimits

Vorlagen schlagen für jeden Dienst Limits für den Arbeitsspeicher vor und, wo es sinnvoll ist, für CPU und Prozesse. Der Assistent zeigt sie vorausgefüllt unter **Ressourcenlimits**; ein leeres Feld bedeutet kein Limit. Eine Warnung erscheint, wenn sich alle Speicherlimits auf dem Server auf mehr summieren, als er hat.

Gespeichert wird nur, was von den Vorschlägen abweicht. Eigene Werte bleiben bei Updates erhalten, alles andere folgt den Vorschlägen der installierten Version. Anwendungen, die vor dieser Funktion installiert wurden, haben keine Limits und laufen ohne weiter, bis in ihren Einstellungen welche gesetzt werden.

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

### Anwendungen in Swarms

Eine Anwendung, deren Vorlage das unterstützt, lässt sich auch in einem [Swarm](./container-manager.md) des Add-ons Container installieren. Sie wird ein Stack des Swarms, den nur der Store ändert: Container zeigt ihn schreibgeschützt. Die Installation auf einem einzelnen Server funktioniert wie bisher, und eine Installation kann nicht zwischen Server und Swarm umziehen.

- **Add-on:** Ein Server des Swarms mit dem Application Store genügt. Fällt der letzte weg, laufen die Anwendungen weiter und können entfernt, aber erst wieder installiert oder geändert werden, wenn ein Server das Add-on hat.
- **Geplante Swarms:** Eine Anwendung kann installiert werden, bevor der Swarm läuft. Sie wartet (Status **Wartet**) und folgt, sobald der Swarm gestartet ist. Eine Änderung, ein neues Bereitstellen oder das Entfernen tritt an die Stelle dessen, was noch wartet.
- **Webadressen:** Ein Server des Swarms, der **Eingangsserver**, nimmt sie entgegen. Er braucht den Application Store und eine öffentliche IPv4-Adresse. Zur Wahl stehen sein Hostname, seine Domains des Add-ons DNS und zufällige Adressen. HTTPS kommt vom gemeinsamen Ingress dieses Servers. Daneben hat jede Anwendung mit Webadresse ihr eigenes kleines Gateway und ihr eigenes Netzwerk; das Gateway gibt Anfragen an die Container weiter, gleich auf welchem Server sie laufen. Andere Server des Swarms antworten nicht für diese Adressen; sie sind also nicht erreichbar, solange der Eingangsserver ausfällt.
- **Arbeitsspeicher des Eingangsservers:** Planen Sie etwa 20 bis 40 MB für jede Anwendung mit Webadresse ein; ihr Gateway erhält nie mehr als 128 MB. Anwendungen ohne Webadresse brauchen kein Gateway.
- **Anderer Eingangsserver:** DNS-Einträge, zufällige Adressen und Routen ziehen von selbst um. Adressen auf dem Hostnamen des Servers erhalten den Hostnamen des neuen, und eigene Domains müssen Sie selbst auf den neuen Server zeigen lassen. Kann ein Name nicht umziehen, ändert sich nichts und der Store nennt ihn. Der frühere Server wird aufgeräumt, auch später, falls er gerade nicht antwortet. Ein Eingangsserver, der den Swarm verlässt, wird gemeldet und nie von selbst ersetzt. Das gilt auch für einen, der ausgeschaltet oder nicht erreichbar ist: Nach wenigen Minuten zeigen seine Anwendungen **Braucht Aufmerksamkeit** mit dem Grund, und sie laufen von selbst weiter, sobald er wieder da ist. In der Zwischenzeit lässt sich ein anderer Eingangsserver wählen. Solange er diese Rolle hat, lässt sich sein Add-on Application Store nicht entfernen.
- **Solange niemand den Swarm verwalten kann** (seine Manager haben keine Mehrheit, oder er wird gerade wiederhergestellt): Die Anwendungen laufen dort weiter, wo ihre Server laufen, aber der Store kann sie nicht prüfen. Sie zeigen **Braucht Aufmerksamkeit** mit diesem Grund. Eine Meldung über eine fehlgeschlagene Anwendung gibt es nicht, denn das Problem meldet der Swarm selbst. Sobald der Swarm wieder verwaltet werden kann, sieht der Store etwa drei Minuten lang in kurzen Abständen nach und meldet danach, was wirklich nicht läuft.
- **Ports:** `private` (nur innerhalb des Swarms) oder `public` (auf **jedem** Server des Swarms). "Nur dieser Server" und einzelne Adressen gibt es in einem Swarm nicht; solche Ports sind dort privat.
- **Daten:** Volumes werden behalten und geschützt wie die jedes [Stacks](./container-manager.md): an einen Server gebunden und nie ohne Entscheidung leer gestartet. Solange dieser Server ausfällt, wartet die Anwendung auf ihn. Offene Entscheidungen stehen in den **Volumes** des Swarms. Konnte ein ausgeschalteter Server nicht nach früheren Daten durchsucht werden, nennt die Meldung ihn: Starten Sie ihn oder entscheiden Sie ohne ihn.
- **Andere Anwendungen:** Abhängigkeiten sind enthalten oder eine Installation im **selben** Swarm. Das Netzwerk `swarm-shared` ist das einzige, dem eine Anwendung beitreten kann.
- **Updates:** Befehle eines Updates laufen im laufenden Container, gleich auf welchem Server. Nach einer Unterbrechung, zum Beispiel einem Neustart von Decabill, geht ein Vorgang dort weiter, wo er stehen blieb; ein Befehl, der in diesem Moment lief, kann ein zweites Mal laufen. Läuft die neue Version nicht innerhalb von 15 Minuten, wird die vorherige wiederhergestellt, und die Installation nennt das. Änderungen, die die neue Version bereits an ihren Daten vorgenommen hat, werden nicht rückgängig gemacht.
- **Container, die sich immer wieder beenden:** Viele Anwendungen beenden sich einige Male mit einem Fehler, bis ihre Datenbank antwortet; das allein ist noch kein Fehlschlag. Der Store wartet nicht länger, wenn sich ein Dienst mindestens fünfmal mit einem Fehler beendet hat und das seit fünf Minuten so geht, während alles andere der Anwendung läuft. Zwei Minuten genügen, wenn alles andere schon vor der Änderung lief. Ein Update kehrt dann zur vorherigen Version zurück, jede andere Änderung zeigt **Braucht Aufmerksamkeit** mit der letzten Meldung von Docker. Solange ein anderer Dienst noch heruntergeladen oder gestartet wird, und bei Containern, die Docker wegen einer fehlgeschlagenen Zustandsprüfung beendet, gelten die 15 Minuten.
- **Umentscheiden:** Solange ein Vorgang nur darauf wartet, dass seine Container bereit sind, können Sie bereits die Einstellungen ändern, die Anwendung entfernen oder einen anderen Eingangsserver wählen. Ein Update läuft mit den neuen Einstellungen weiter. Während etwas an Docker übergeben wird oder ein Befehl eines Updates läuft, bittet der Store Sie zu warten.
- **Entfernen:** Die Daten bleiben auf ihrem Server, und eine unter demselben Namen installierte Anwendung macht mit ihnen weiter. Erzeugte Passwörter sind dann neu: Lassen Sie sie vor dem Entfernen anzeigen, notieren Sie sie und geben Sie sie wieder ein. Bei einem anderen Namen fragt der Store, ob die Daten verwendet werden sollen. Mit **Daten löschen** werden sie ebenfalls gelöscht; antwortet ein Server nicht, bricht das Entfernen mit dem Grund ab und kann wiederholt werden.

Anforderungen einer Vorlage an andere Add-ons zählen so: DNS auf dem Eingangsserver, Netzwerk und Interconnect auf jedem Server des Swarms.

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
apps/<app>/<version>/           manifest.yaml, compose.yaml, compose.swarm.yaml (optional), README.md, README.de.md
```

Jede Version hat ihren eigenen Ordner (Vorlagenversion, semver) neben der Version der Anwendung (`appVersion`). Das Manifest deklariert:

- `env`: die `.env`-Einträge mit Typ (`string`, `password`, `text`, `integer`, `boolean`, `enum`, `email`, `url`, `hostname`), `default`, berechnetem `value`, zufälligem `generate` (`alnum`, `hex`, `base64url`, `safe`), `secret`, `editable` (`always`, `advanced`, `never`), Prüfregeln und `when`-Bedingungen
- `ports` (`count` veröffentlicht einen Bereich von bis zu 200 aufeinanderfolgenden Ports als einen Eintrag), `http`, `dependencies` (enthaltene Services und `provides`), `outputs`
- `requires.modules` (`dns-manager`, `network-manager`, `interconnect`) und `requires.host` (`vm-max-map-count`, `gvisor`)
- `updates.from` (Versionen, die darauf aktualisieren dürfen) und `updates.steps` (Befehle vor oder nach der Bereitstellung)
- `compatibleOsImages`, `resources`, `channel`, `deprecated`
- `targets` (`server`, `swarm`): wo die Version läuft

Vorgeschlagene Limits sind das übliche `deploy.resources.limits` der Dienste in `compose.yaml`. Decabill-Versionen ohne diese Funktion wenden sie als feste Limits an.

Werte können `${env.KEY}`, `${install.project}`, `${service.fqdn}`, `${http.<name>.url}`, `${port.<name>.hostPort}`, `${host.<service>}`, `${dep.<name>.<KEY>}` und `${platform.acmeEmail}` verwenden; es gibt keine Funktionen und keinen Code. Decabill schreibt die Werte in einfachen Anführungszeichen in die `.env` (Docker Compose liest sie wörtlich) und ergänzt Ports, Traefik-Labels, Eigentümer-Labels, Netzwerk-Aliase und Netzwerke selbst im Compose-Baum, sodass ein Wert nie Struktur einschleusen kann.

#### Vorlagen für Swarms

`targets: [server, swarm]` im Manifest sagt, wo eine Version läuft; ohne die Angabe nur auf einzelnen Servern. `compose.yaml` ist immer erforderlich. Eine optionale `compose.swarm.yaml` (nur mit `swarm` in `targets`) ersetzt sie in Swarms und hat für alles, worauf sich das Manifest bezieht, dieselben Dienstnamen. Decabill-Versionen ohne diese Funktion überspringen Versionen mit `targets` und bieten die vorherige weiter an. Schreiben Sie `targets` nie in die `index.yaml`: Sie lehnen dann das ganze Repository ab.

Vorlagen werden geschrieben wie bisher. Für Swarms übersetzt Decabill `restart` in eine Restart-Policy, `restart: "no"` in einen Job, der je Bereitstellung einmal läuft, kurzes `tmpfs` und `shm_size` in tmpfs-Mounts und den `content` von Konfigurationen in Docker Configs, lässt `depends_on` weg und behält `no-new-privileges` (ab Docker 25). Mit `swarm` in `targets` nicht möglich: `network_mode`, `devices`, `runtime`, `pid`, `ipc`, anderes `security_opt`, Host-Pfade, der Docker-Socket, `requires.host`, `role: ingress`, jeder andere Dienst-Schlüssel, den Docker Swarm nicht kennt, mehrere Replikate mit einem Volume sowie Namen wie `PATH` oder `DOCKER_*` in `env`.

Eine Vorlage für Swarms muss damit zurechtkommen, dass Dienste in **beliebiger Reihenfolge** starten: Wer vor seiner Datenbank oder vor dem Ende eines einmaligen Dienstes startet, wartet oder beendet sich und wird neu gestartet. Sich mit einem Fehler zu beenden ist bis zu fünf Minuten lang in Ordnung (siehe **Container, die sich immer wieder beenden**); eine Anwendung, die für den ersten Start länger braucht, sollte im Container warten. Dienste, die sich ein Volume teilen, laufen auf einem Server.

### Richtlinienprüfung

Eine Version ist nur installierbar, wenn ihre Compose-Datei die Prüfung besteht: Images mit Versions-Tag (Digest empfohlen), kein `build`, `ports`, `container_name`, `extends`, `profiles`, `links`, `volumes_from` oder `cgroup_parent`, keine privilegierten Container, Host-Namespaces, Host-Geräte, zusätzlichen Capabilities, Host-Pfade oder Docker-Socket (vertrauenswürdige Repositories dürfen Ausnahmen mit Begründung deklarieren), keine externen Netzwerke und Volumes oder solche mit festem Namen, keine `configs` / `secrets` aus Dateien, keine Labels `io.decabill.*` oder `traefik.*`, kein Dienstname, `hostname`, `domainname`, Alias oder Name in `extra_hosts`, der mit `as-` oder `decabill-` beginnt (groß oder klein geschrieben), nur die Log-Treiber `json-file`, `local`, `none` und `journald` (andere nur in vertrauenswürdigen Repositories), jede `${VAR}` im Manifest deklariert und nur in `environment`, `command`, `entrypoint`, `healthcheck` oder dem `content` von Konfigurationen verwendet (Compose setzt Variablen ein, bevor ein Schlüssel wirkt; alle anderen Schlüssel müssen wörtlich angegeben sein) und eine OSI-anerkannte Lizenz (Source-available-Lizenzen wie SSPL, BUSL, Elastic License oder die Sustainable Use License werden abgelehnt).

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
- Swarms: `GET /contributor/addon/application-store/swarm-targets` und `GET|POST|PUT /contributor/addon/application-store/swarms/{swarmId}[/web-entry|/installations...]`, für Admins unter `/admin/billing/...`, mit denselben Scopes. Ereignisse enthalten `swarmId`; `subscriptionId` und `itemId` sind null.
- Admin: dieselben Service-Routen unter `/admin/billing/...` und `/admin/billing/contributor/addon/application-store/{catalog,installations,repositories}`; Scope `applications:admin`.
- Öffentlich: `GET /contributor/addon/application-store/public-apps` (30 Anfragen pro Minute und Client), nur für Repositories mit eingeschalteter öffentlicher Liste.
- Webhooks (nur IDs, Namen, Versionen und Status): `app_installation.installed`, `app_installation.updated`, `app_installation.uninstalled`, `app_installation.failed`, `app_installation.taken_down`, `app_repository.synced`, `app_repository.sync_failed`.
- In-App-Benachrichtigungen für Installationen (Kunde) und fehlgeschlagene Repository-Abrufe (Mitarbeitende); eine E-Mail bei fehlgeschlagenen Vorgängen (Routing-Gruppe **Service**), in Swarms auch eine, wenn laufende Anwendungen ausfallen, zum Beispiel weil ein Server verloren geht; das Action Center listet Dienste mit fehlerhaften Anwendungen.
- Fehler: `APP_STORE_INVALID_VALUES` (mit `issues`), `APP_STORE_TEMPLATE_NOT_INSTALLABLE`, `APP_STORE_NAME_TAKEN`, `APP_STORE_INSTALLATION_BUSY`, `APP_STORE_DEPENDENCY_IN_USE`, `APP_STORE_UPDATE_NOT_ALLOWED`, `APP_STORE_CONFIRM_NAME`; in Swarms außerdem `APP_STORE_TARGET_UNSUPPORTED`, `APP_STORE_SWARM_STORE_MISSING`, `APP_STORE_SWARM_ENTRY_MISSING`, `APP_STORE_SWARM_ENTRY_INVALID`, `APP_STORE_SWARM_ENTRY_NAMES` und die Fehler von [Stacks](./container-manager.md). Eine Installation in einem Swarm nennt den Grund ihres Status als `statusCode`.

## Daten und Geheimnisse

Werte des Kunden, erzeugte Geheimnisse, Ausgaben und die erzeugten Dateien werden AES-256-GCM-verschlüsselt gespeichert (`billing_app_store_installations`); die vorherige Fassung bleibt für die automatische Wiederherstellung nach fehlgeschlagenen Updates erhalten. Die Konsole maskiert Geheimnisse, bis sie angezeigt werden (Schreib-Scope). Webhooks, Logs und das Audit-Protokoll enthalten nie Werte. Repository-Caches enthalten nur den verifizierten Index und die Dateien; Zugangsdaten werden nicht gespeichert.

## Sicherheit

- **Vertrauen:** Nur Repositories mit konfigurierten Ed25519-Schlüsseln werden abgerufen; die Signatur des Index wird vor dem Lesen geprüft und jede Datei gegen ihren sha256; ältere Indizes werden abgelehnt. Schlüssel im Repository gelten nie von sich aus als vertrauenswürdig. Ein kompromittierter Signaturschlüssel eines vertrauenswürdigen Repositorys oder eine bösartige Vorlage daraus könnte trotzdem Container mit den Regeln bereitstellen, die dieses Repository aufheben darf (der gemeinsame Ingress und der Agenstra Worker binden den Docker-Socket ein).
- **Vorlagen:** Die Richtlinienprüfung lehnt privilegierte Container, Host-Namespaces, Geräte, zusätzliche Capabilities, Host-Pfade, den Docker-Socket, nicht festgelegte Images, Konfigurationen aus Dateien, reservierte Labels und Netzwerke, Namen anderer Anwendungen (Dienst, Hostname und Alias), Log-Treiber, die Logs vom Server wegschicken, Befehle mit zusätzlichen Rechten beim Start oder Stopp eines Containers, nicht deklarierte Variablen, Variablen in wörtlich zu prüfenden Schlüsseln und Source-available-Lizenzen ab; nur vertrauenswürdige Repositories dürfen einige Regeln aufheben, jeweils mit Begründung. Werte stehen in einfachen Anführungszeichen in der `.env`; Struktur wird nur im gelesenen Compose-Baum ergänzt. Prüfungen per `pattern` der Vorlage laufen auf dem Server mit Zeitlimit; ein Muster mit katastrophalem Backtracking lässt nur den Wert durchfallen.
- **Was schon da ist:** Ein Name wird nur verwendet, wenn er frei ist. Hat der Server bereits ein Compose-Projekt `as-<Name>`, das der Store nicht bereitgestellt hat, ein Volume dieses Projekts oder einen Ordner `/opt/compose/as-<Name>` mit anderen Dateien darin, oder hat ein Swarm bereits einen Stack mit diesem Namen, wird die Installation abgelehnt und nichts verändert. Auch das Entfernen der abgelehnten Installation lässt alles davon in Ruhe, selbst mit **Daten löschen**. Der Store entfernt nur, was die Labels genau dieser Installation trägt. Volumes, die Sie von Hand für eine noch nicht installierte Anwendung wiederherstellen, gelten ebenfalls als fremd: Installieren Sie zuerst die Anwendung und stellen Sie sie dann wieder her.
- **Übrig gebliebene Projekte:** Gehört das Projekt `as-<Name>` zu einer Installation, die es auf diesem Server nicht mehr gibt, sagt die Meldung das. Entfernen Sie das Projekt zuerst unter **Container**, oder wählen Sie einen anderen Namen. Die Ausnahme ist der gemeinsame Traefik: Ein übrig gebliebener wird vom Store selbst ersetzt, seine Zertifikate bleiben, und die Container in seinem Netzwerk werden wieder verbunden. Webadressen antworten dabei einige Sekunden nicht.
- **Der Ordner einer Anwendung:** `/opt/compose/as-<Name>` gehört zur Anwendung und wird mit ihr gelöscht, auch mit Dateien, die Sie dort abgelegt haben.
- **Fehlgeschlagene Versuche älterer Versionen:** Bis Version 6.3.0 konnte ein Projekt, dessen Anlegen fehlschlug, den Ordner `/opt/compose/<Name>` zurücklassen. Ein neuer Versuch wird dann abgelehnt, weil der Ordner nicht leer ist. Verschieben oder löschen Sie den Ordner auf dem Server, oder wählen Sie einen anderen Namen.
- **Fremde Container und Dienste:** Laufen unter dem Projekt oder Stack einer Anwendung Container oder Dienste, die nicht zu ihr gehören, wird sie weder geändert noch entfernt. Die Meldung sagt das. Entfernen Sie diese auf dem Server oder im Swarm; im Swarm läuft das Entfernen danach von selbst weiter.
- **Images:** Anwendungen laufen aus Container-Images ihrer Herausgeber. Für Inhalt und Sicherheit eines Images ist dessen Herausgeber verantwortlich; die Richtlinienprüfung betrachtet die Vorlage, nicht die Software in den Images. Der Store und der Installationsassistent zeigen diesen Hinweis an.
- **Ports:** Ports sind standardmäßig privat; 22, 80 und 443 sind für SSH und den Ingress reserviert. Docker veröffentlicht **öffentliche** Ports selbst (iptables), unabhängig von den Firewall-Regeln des Add-ons Netzwerk auf dem Host: Bevorzugen Sie für Datenbanken "Nur dieser Server" oder eine private Adresse und nutzen Sie Provider-Firewalls als äußere Schicht.
- **Swarms:** Jede Anwendung mit Webadresse hat ihr eigenes Gateway und ihr eigenes Overlay-Netzwerk; Anwendungen können sich dort weder erreichen noch füreinander antworten. Ein Gateway hat keinen Docker-Socket, keinen veröffentlichten Port, keine API und keine zusätzlichen Rechte, sein Dateisystem ist schreibgeschützt und sein Arbeitsspeicher begrenzt. Es antwortet nur für die Hostnamen seiner Anwendung und nur dem gemeinsamen Ingress des Eingangsservers; alles andere erhält 404. Anwendungen sehen die Adresse, die der Ingress für einen Besucher nennt; eigene Angaben des Besuchers dazu werden verworfen. Namen von Netzwerken, die mit `decabill-` beginnen, sind reserviert: Weder Vorlagen noch Ihre eigenen Stacks können sie anlegen oder ihnen beitreten.
- **Abruf:** flache Klone ohne Submodule, Hooks, symbolische Links oder lokale Transporte, festgelegte SSH-Host-Schlüssel, Größenbegrenzungen, nur https oder SSH (http und private Adressen nur mit `BILLING_APP_STORE_ALLOW_INSECURE_SOURCES` in der Entwicklung). Hostnamen von Repositories werden vor dem Aufruf von `git` auf öffentliche Adressen geprüft; `git` löst sie erneut auf.
- **Geheimnisse:** verschlüsselt gespeichert, in der Konsole maskiert, bis sie angezeigt werden (Schreib-Scope), nie in Webhooks, Logs oder dem Audit-Protokoll.
- **Empfehlungen:** Den Signaturschlüssel nur in CI-Secrets halten und bei Verdacht austauschen; Repositories Dritter nur nach Prüfung hinzufügen (sie gelten nie als vertrauenswürdig); `app_installation.failed` und `app_repository.sync_failed` überwachen.

## Verhältnis zu den integrierten Stacks

Die integrierten Cloud-Init-Stacks (Decabill, Agenstra Controller und Manager) bleiben unverändert. Das offizielle Repository bietet dieselbe Software als Store-Anwendungen an (`decabill`, `agenstra-controller`, `agenstra-manager`), mit erzeugten Datenbankpasswörtern, passwortgeschütztem Valkey und den APIs hinter dem gemeinsamen Ingress statt veröffentlichter Ports.
