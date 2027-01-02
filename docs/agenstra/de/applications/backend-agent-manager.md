<!-- nav: Backend Agent Manager -->

# Backend Agent Manager

NestJS-Backend-Anwendung, mit der Sie KI-Agenten über eine HTTP-REST-API und ein WebSocket-Gateway verwalten und mit ihnen interagieren.

## Zweck

Diese Anwendung stellt ein vollständiges System zur Agentenverwaltung bereit. Dazu importiert sie **`AgentsModule`** aus `@forepath/agenstra/backend` und **`MonitoringModule`** aus `@forepath/shared/backend`; diese bündeln die HTTP-API des Agent Managers, das WebSocket-Gateway, die Docker-Integration und die Health-Endpoints.

## Funktionen

Diese Anwendung bietet:

- **HTTP-REST-API** Vollständige CRUD-Operationen für die Agentenverwaltung
- **WebSocket-Gateway** Bidirektionale Kommunikation mit Agenten in Echtzeit
- **Container-Integration** Verwaltung von Docker-Containern für die Ausführung der Agenten. Die Container einer Umgebung heißen `agenstra-<role>-<agentId>`: `agenstra-worker-<agentId>` (Worker) und `agenstra-egress-<agentId>` (Egress-Guard), beide mit dem Label `io.agenstra.agent-id=<agentId>` (Worker zusätzlich mit `io.agenstra.worker=1`). Die Agent-ID wird vergeben, bevor ein Container angelegt wird; neu erstellte Container behalten den Namen, und Container bestehender Umgebungen werden beim Start nach diesem Muster umbenannt
- **Stufen der Container-Isolation** Docker-Runtime pro Umgebung (`runc`, gVisor `runsc-systrap` oder gVisor auf KVM `runsc-kvm`) oder eine KVM-microVM (microVM-Worker-Image auf `runc`); angeboten erst, nachdem die Runtime-Prüfungen erfolgreich waren; siehe [Container-Isolationsstufen](../features/container-isolation.md)
- **Egress-Guard** Sidecar pro Agent, der ausgehenden Web-Traffic filtert (Squid/dnsmasq/iptables) und Entscheidungs-Events meldet; siehe [Egress-Filterung](../features/egress-filtering.md)
- **Sichere Authentifizierung** Prüfung von OIDC-Access-Token (oder statischer API-Schlüssel) für HTTP-Endpoints und datenbankgestützte Authentifizierung für WebSocket
- **Datenbankunterstützung** PostgreSQL mit TypeORM für die Datenhaltung
- **Automatische Migrationen** Automatische Migration des Datenbankschemas beim Start
- **Rate Limiting** Konfigurierbares Rate Limiting für alle API-Endpoints
- **CORS-Konfiguration** Für den Produktivbetrieb sichere CORS-Standardwerte
- **KI-Assistenten als Erweiterungen** OpenCode über die API seines HTTP-Servers ist eingebaut; Pakete können weitere Assistenten ergänzen

## Architektur

Die Anwendung basiert auf:

- **NestJS** Progressives Node.js-Framework
- **TypeORM** Objektrelationales Mapping für Datenbankoperationen
- **OIDC-Identitätsanbieter** (optional; alternativ API-Schlüssel)
- **Socket.IO** WebSocket-Kommunikation
- **Docker** Container-Verwaltung für die Ausführung der Agenten
- **PostgreSQL** Datenbank für die Agenten

Das Nest-`AppModule` verbindet TypeORM, die hybride HTTP-Authentifizierung (Guard für OIDC-Access-Token oder statischer API-Schlüssel), das Throttling und die Framework-Implementierung **`AgentsModule`**.

## API-Endpoints

Alle HTTP-Endpoints beginnen mit `/api` und sind durch OIDC-Authentifizierung geschützt (oder durch Authentifizierung per API-Schlüssel, wenn `STATIC_API_KEY` gesetzt ist).

### Agentenverwaltung

- `GET /api/agents` - Alle Agenten auflisten (unterstützt die Query-Parameter `limit` und `offset`)
- `GET /api/agents/progress` - Laufende Anlege- und Aktualisierungsvorgänge von Umgebungen (Schritt, Prozentwert)
- `GET /api/agents/:id` - Einen einzelnen Agenten per UUID abrufen
- `POST /api/agents` - Einen neuen Agenten anlegen (liefert ein automatisch erzeugtes Passwort; optional `isolationLevel` (`standard`, `sandboxed`, `sandboxed-kvm`, `microvm`), `capabilityRevision`, `isolationSelection`; `400` mit `code: E_ISOLATION_RUNTIME_FAILED`, wenn ein gVisor-Container oder eine microVM nicht gestartet werden kann, `409` bei veralteter oder nicht verfügbarer Isolationsstufe, `503`, wenn der Host keine Umgebungen ausführen kann)
- `POST /api/agents/:id` - Einen bestehenden Agenten aktualisieren
- `DELETE /api/agents/:id` - Einen Agenten löschen
- `GET /api/agents/:id/models` - Die für den Agenten verfügbaren Modelle auflisten (providerspezifisch)

### Agenten-Lebenszyklus

- `POST /api/agents/:id/start` - Den Agent-Container starten
- `POST /api/agents/:id/stop` - Den Agent-Container stoppen
- `POST /api/agents/:id/restart` - Den Agent-Container neu starten

### Umgebungsvariablen

Änderungen werden gespeichert und mit dem Docker-Container des Agenten synchronisiert. Container, die das eingehängte Umgebungs-Volume nutzen, werden an Ort und Stelle neu gestartet (nie gelöscht), damit neue Variablen wirksam werden; ältere Container werden einmalig neu erstellt und migriert. Siehe [Agentenverwaltung – Umgebungsvariablen](../features/agent-management.md#umgebungsvariablen).

- `GET /api/agents/:agentId/environment` - Variablen auflisten (`limit`, `offset`)
- `GET /api/agents/:agentId/environment/count` - Variablen zählen
- `POST /api/agents/:agentId/environment` - Variable anlegen (`201 Created`)
- `PUT /api/agents/:agentId/environment/:id` - Variable aktualisieren
- `DELETE /api/agents/:agentId/environment/:id` - Eine Variable löschen
- `DELETE /api/agents/:agentId/environment` - Alle Variablen löschen

### Egress-Guard (Filterung des Web-Traffics)

Nachrichtenfilter und Egress-Richtlinie kommen mit der wirksamen Agent-Konfiguration, die der Controller überträgt (die früheren Routen `/api/agents-filters` wurden entfernt). Siehe [Nachrichtenfilter](../features/message-filters.md) und [Egress-Filterung](../features/egress-filtering.md).

- `GET /api/agents/:id/egress` - Guard-Status, geltende Richtlinie, Nachrichtenfilter und letzte Entscheidungs-Events
- `GET /api/egress/events` - Zusammengefasste Entscheidungs-Events (`afterSeq`, `limit`, `agentId`), die der Job `egress-events-ingest` des Controllers abruft

Umgebungsvariablen: `AGENT_EGRESS_GUARD_ENABLED`, `AGENT_EGRESS_GUARD_IMAGE`, `AGENT_EGRESS_GUARD_MEMORY_MB`, `AGENT_EGRESS_EVENTS_COLLECTOR_ENABLED`, `AGENT_EGRESS_EVENTS_POLL_INTERVAL_MS`, `AGENT_EGRESS_EVENTS_RETENTION_HOURS`.

### Container-Isolation

Die Isolationsfähigkeiten werden beim Start, regelmäßig, auf Anforderung und nach wiederholten Runtime-Fehlern einer gVisor-Stufe (pro Stufe gezählt) geprüft. Agent-Antworten enthalten `isolation` (`level`, `runtime`, `selection`). Siehe [Container-Isolationsstufen](../features/container-isolation.md).

- `GET /api/isolation` - Aktueller Fähigkeitsdatensatz (Status und Begründungscode von `levels.standard` / `levels.sandboxed` / `levels.sandboxed-kvm` / `levels.microvm`, `recommendedLevel`, `availableLevels`, `revision`, `probedAt`, `probing`)
- `POST /api/isolation/probe` - Jetzt alle Stufen erneut prüfen (schließt sich einer laufenden Prüfung an; Ergebnisse, die jünger als 30 s sind, werden wiederverwendet)

Umgebungsvariablen: `AGENT_SANDBOX_RUNTIME`, `AGENT_SANDBOX_SHARED_NETNS_RUNTIME`, `AGENT_ISOLATION_SANDBOX_ENABLED`, `AGENT_SANDBOX_KVM_RUNTIME`, `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME`, `AGENT_ISOLATION_SANDBOX_KVM_ENABLED`, `AGENT_ISOLATION_MICROVM_ENABLED`, `AGENT_MICROVM_IMAGE`, `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS`, `AGENT_ISOLATION_PROBE_ENABLED`, `AGENT_ISOLATION_PROBE_INTERVAL_MS`, `AGENT_ISOLATION_PROBE_TIMEOUT_MS`, `AGENT_ISOLATION_PROBE_IMAGE`, `AGENT_ISOLATION_FAILURE_THRESHOLD`. Die gVisor-Runtimes (und mit `/dev/kvm` die KVM-Runtimes) werden auf dem Host eingerichtet (per cloud-init oder `apps/agenstra/backend-agent-manager/host/agenstra-gvisor.sh`), nicht vom Manager-Container.

### Chat-Sitzungen

Für Benutzer sichtbare Chat-Sitzungen pro Agentenumgebung (die primäre Sitzung sowie von Betreibern angelegte Threads). Suffixe verborgener Sitzungen werden hier nicht offengelegt. Siehe [Chat-Oberfläche](../features/chat-interface.md).

- `GET /api/agents/:agentId/chats` - Sitzungen auflisten (`limit`, `offset`)
- `GET /api/agents/:agentId/chats/count` - Sitzungen zählen
- `POST /api/agents/:agentId/chats` - Eine Benutzersitzung anlegen (`201 Created`)
- `GET /api/agents/:agentId/chats/:chatId` - Eine Sitzung abrufen
- `PUT /api/agents/:agentId/chats/:chatId` - Titel einer Sitzung ändern
- `DELETE /api/agents/:agentId/chats/:chatId` - Eine Sitzung löschen
- `GET /api/agents/:agentId/chats/:chatId/messages` - Nachrichten einer Sitzung auflisten (`limit`, `offset`)

Agentenprofil-Antworten enthalten `chats` und `primaryChatId`.

### Metadaten zu Nachrichten

- `GET /api/agents/:id/messages/latest-agent` - Metadaten der letzten Chat-Nachricht des Agenten zur Erkennung ungelesener Nachrichten

### Konfigurations-Overrides des Workspaces

- `GET/PUT/DELETE /api/configuration-overrides...` - Konfigurations-Overrides des Workspaces (siehe OpenAPI)

### Konfiguration

- `GET /api/config` - Konfigurationsparameter abrufen, darunter die URL des Git-Repositorys, die verfügbaren Agententypen (mit Fähigkeiten bzw. Transport) und die Fähigkeiten zur Container-`isolation`

### Dateioperationen

- `GET /api/agents/:agentId/files` - Inhalt eines Verzeichnisses auflisten
- `GET /api/agents/:agentId/files/:path` - Dateiinhalt lesen
- `POST /api/agents/:agentId/files/:path` - Datei oder Verzeichnis anlegen
- `PUT /api/agents/:agentId/files/:path` - Dateiinhalt schreiben
- `DELETE /api/agents/:agentId/files/:path` - Datei oder Verzeichnis löschen
- `PATCH /api/agents/:agentId/files/:path` - Datei oder Verzeichnis verschieben

Dateioperationen sind auf den Workspace des Agenten (`/app`) beschränkt: Absolute Pfade außerhalb davon, `..`-Segmente und Pfade, deren kanonisches Ziel (nach Auflösen symbolischer Links) den Workspace verlässt, werden mit `400` abgelehnt. Alle Befehle laufen als nicht privilegierter Runtime-Benutzer `agenstra`, wobei Pfade als argv übergeben werden (nie in Shell-Strings eingesetzt); eigene Worker-Images müssen daher einen Benutzer `agenstra` mitbringen. Lesezugriffe streamen nur reguläre Dateien (keine FIFOs oder Geräte). Dateien, die frühere Versionen als root in `/app` angelegt haben, gehören bis zum nächsten Container-Start weiterhin root (der Entrypoint des Workers überträgt `/app` dann an `agenstra`); bis dahin liefert eine Änderung über die API `400` (Zugriff verweigert). Pfade mit Steuerzeichen werden abgelehnt. Siehe [Dateiverwaltung](../features/file-management.md#beschränkung-auf-den-workspace).

### System-Dateioperationen (nur Agent Controller)

Vertrauenswürdiger Kanal für Konfiguration, die der Agent Controller in Worker-Container einspielt (OpenCode-Schichtdateien, Kontextanhänge unter `/opt/agenstra/context`). Der Agent Controller leitet niemals Requests von Endbenutzern hierher weiter.

- `GET /api/agents/:agentId/system-files?path=` - Ein System- oder Workspace-Verzeichnis auflisten
- `PUT /api/agents/:agentId/system-files/:path` - Dateiinhalt schreiben (maximal 10MB)
- `POST /api/agents/:agentId/system-files/:path` - Datei oder Verzeichnis anlegen
- `DELETE /api/agents/:agentId/system-files/:path` - Datei oder Verzeichnis löschen

Relative Pfade und Pfade innerhalb des Workspaces verhalten sich wie bei der oben beschriebenen Datei-API. Absolute Pfade außerhalb des Workspaces installiert ein einzelnes Skript im Container als root: Es durchläuft die übergeordneten Verzeichnisse mit `cd -P`, lehnt Bestandteile ab, die symbolische Links sind (`400`), bereitet Dateien in einem privaten Staging-Verzeichnis mit `0700` vor, das root gehört, installiert sie mit `mv -fT` (schreibt oder `chmod`-t also nie durch einen vom Agenten platzierten symbolischen Link, auch nicht in übergeordneten Verzeichnissen, die dem Agenten gehören) und belässt die Einträge im Besitz von root mit dem Modus `u=rwX,go=rX` (für den Agenten lesbar, aber nicht beschreibbar). Beim Löschen wird ein abschließender symbolischer Link selbst entfernt. Geschützte Systembäume (`/etc`, `/usr`, `/bin`, `/sbin`, `/lib*`, `/boot`, `/dev`, `/proc`, `/sys`, `/root`, `/run`, `/var`, `/opt/workspace`) und `/` werden abgelehnt (`400`). Aufrufe als root laufen über `/usr/bin/env -i` mit festem System-`PATH`, und Loader- bzw. libc-Hooks (`LD_PRELOAD`, `LD_DEBUG_OUTPUT`, `GLIBC_TUNABLES`, …) werden für den `env`-Prozess selbst geleert. Agent Controller und Agent Manager müssen gemeinsam aktualisiert werden: Ein Agent Controller dieser Version kann Schichtdateien und Anhänge nicht mit einem älteren Manager synchronisieren (fehlende Route `system-files`), und ein älterer Controller kann absolute Schichtpfade nicht mit diesem Manager synchronisieren (sie werden bei `/files` abgelehnt).

### Operationen der Versionsverwaltung

- `GET /api/agents/:agentId/vcs/status` - Git-Status abrufen
- `GET /api/agents/:agentId/vcs/branches` - Alle Branches auflisten
- `GET /api/agents/:agentId/vcs/diff?path={filePath}` - Diff einer Datei abrufen
- `POST /api/agents/:agentId/vcs/stage` - Dateien stagen
- `POST /api/agents/:agentId/vcs/unstage` - Dateien aus dem Staging entfernen
- `POST /api/agents/:agentId/vcs/commit` - Gestagte Änderungen committen
- `POST /api/agents/:agentId/vcs/push` - Änderungen zum Remote pushen
- `POST /api/agents/:agentId/vcs/pull` - Änderungen vom Remote pullen
- `POST /api/agents/:agentId/vcs/fetch` - Änderungen vom Remote abrufen (Fetch)
- `POST /api/agents/:agentId/vcs/rebase` - Aktuellen Branch rebasen
- `POST /api/agents/:agentId/vcs/branches/:branch/switch` - Zu einem Branch wechseln
- `POST /api/agents/:agentId/vcs/branches` - Einen neuen Branch anlegen
- `DELETE /api/agents/:agentId/vcs/branches/:branch` - Einen Branch löschen
- `POST /api/agents/:agentId/vcs/conflicts/resolve` - Merge-Konflikte lösen
- `POST /api/agents/:agentId/vcs/workspace/prepare-clean` - Einen sauberen Git-Workspace vorbereiten (Hilfe für Automatisierung und Betreiber)
- `POST /api/agents/:agentId/automation/verify-commands` - Befehlskonfiguration der Automatisierung prüfen

Branch- und Ref-Namen (`branch`, `baseBranch`, der Pfadparameter `:branch`) müssen sichere Git-Refs sein: Buchstaben, Ziffern, `/`, `_`, `.` und `-`, nicht beginnend mit `-` oder `.`, ohne `..`, höchstens 255 Zeichen (sonst `400`). Sie werden in Anführungszeichen und nach `--end-of-options` an Git übergeben. Fehlgeschlagene Git-Operationen antworten mit `400` und einer allgemeinen Meldung (z. B. `Failed to rebase`); erklärt werden nur Git-Fehler, die der Benutzer beheben kann (Merge-Konflikte, störende lokale Änderungen, nichts zu committen, ein bereits vorhandener Branch, eine fehlende Ref, ein abgelehnter Push, ein nicht erreichbares Remote, fehlende Zugangsdaten). Die unbearbeitete Git-Ausgabe wird nur protokolliert (Zugangsdaten in URLs geschwärzt, gekürzt). Diffs lehnen HEAD-Versionen ab, die größer als 10 MiB sind (`400`).

Die vollständige Dokumentation der API-Endpoints, die Request- und Response-Schemas sowie die Anforderungen an die Authentifizierung finden Sie in der unten verlinkten Anwendungs- und API-Referenz.

## WebSocket-Gateway

Das Socket.IO-Gateway nutzt denselben HTTP-`PORT` (Standard 3000) unter `http://localhost:3000/socket/agents` (Namespace über `WEBSOCKET_NAMESPACE` änderbar). VNC-Pfad `/socket/vnc`; Engine.IO `/socket.io/`.

### Events

#### Client → Server

- `login` - Authentifizierung mit Agent-ID (UUID oder Name) und Passwort; ein optionales `chatId` stellt diese Sitzung wieder her (ohne Angabe die primäre)
- `chat` - Chat-Nachricht senden (erfordert Authentifizierung); ein optionales `chatId` ordnet die Runde einer für Benutzer sichtbaren Sitzung zu
- `restoreChat` - Verlauf für `{ chatId }` erneut senden, nachdem der Client seinen lokalen Thread geleert hat
- `enhanceChat` / `generateTicketBody` - Isolierte Prompt-Helfer (Ergebnisse per Unicast)
- Weitere Events für Dateien, Terminals (OpenCode-PTY) und Tools gemäß der AsyncAPI des Agent Managers (z. B. `fileUpdate`, `createTerminal`, `terminalInput`, `terminalResize`, `closeTerminal`)

#### Server → Client

- `loginSuccess` - Wird bei erfolgreicher Authentifizierung gesendet
- `loginError` - Wird bei fehlgeschlagener Authentifizierung gesendet
- `chatMessage` - Chat-Verkehr (je nach Nachrichtenoptionen per Broadcast oder Unicast); enthält `chatId`, wenn die Nachricht zu einer gespeicherten Sitzung gehört
- `restoreChatSuccess` - Bestätigung nach Wiederherstellung des Verlaufs für eine `chatId`
- `chatEvent` / `messageFilterResult`
- `chatEnhanceResult` / `ticketBodyResult`
- `gitStateChanged` - Git im Workspace hat sich möglicherweise geändert; Anzeigen für ungespeicherte Änderungen aktualisieren
- `environmentProgress` - Fortschritt beim Anlegen bzw. Aktualisieren einer Umgebung (Schritt plus Prozentwert, tatsächlicher Fortschritt beim Laden des Images); wird an alle Sockets gesendet, die Endzustände `completed` / `failed` jeweils nur einmal
- `containerStats`: Status und Ressourcennutzung des Containers; erstes Event nach der Anmeldung, danach standardmäßig alle 15 Sekunden (`CONTAINER_STATS_SCHEDULER_INTERVAL` in ms)
- `fileUpdateNotification` / Terminal-Events sowie weitere providerspezifische Events gemäß AsyncAPI
- `error` - Wird bei Berechtigungs- oder Verarbeitungsfehlern gesendet

Vollständige Spezifikationen der WebSocket-Events, den Authentifizierungsablauf und Anwendungsbeispiele finden Sie in der unten verlinkten Anwendungs- und API-Referenz.

## Authentifizierung

Die integrierte Registrierung von **Benutzern** und die JWT-Anmeldung gibt es nur im **Agent Controller**. Die Anwendung Agent Manager verwendet je nach Konfiguration **OIDC** (`AUTHENTICATION_METHOD=oidc`; Access-Token, typischerweise die Client-Credentials-Token des Controllers), einen **statischen API-Schlüssel** (`api-key`) oder **Client-Zertifikate** (`mtls`); jede andere Methode führt zu einem Fehler beim Start, und dieser Dienst hat keine `/auth/*`-Endpoints. Betreiber rufen die HTTP-API des Managers in der Regel nie direkt aus einem Browser auf; die Konsole nutzt den Controller, der Requests mit gespeicherten Client-Zugangsdaten weiterleitet.

### HTTP-Endpoints

Alle HTTP-Endpoints sind standardmäßig durch OIDC-Authentifizierung geschützt. Ist `STATIC_API_KEY` gesetzt (oder `AUTHENTICATION_METHOD=api-key`), wird stattdessen die Authentifizierung per API-Schlüssel verwendet.

**OIDC-Authentifizierung**:

- Übergeben Sie ein gültiges OIDC-Access-Token im Header `Authorization`: `Bearer <access-token>`
- Konfigurieren Sie `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (Introspektion, standardmäßig `OIDC_TOKEN_VALIDATION=ONLINE`); setzen Sie `OIDC_AUTHORIZED_PARTIES=<controller client id>` (bereitgestellte Manager erhalten den Wert automatisch) oder `OIDC_AUDIENCE`, damit nur Token des Controllers akzeptiert werden

**Authentifizierung per API-Schlüssel**:

- Übergeben Sie den API-Schlüssel im Header `Authorization`: `Bearer <static-api-key>` oder `ApiKey <static-api-key>`

**mTLS-Authentifizierung** (`AUTHENTICATION_METHOD=mtls`):

- Client-Zertifikate einer CA aus `MTLS_CA_CERT` (typischerweise das Zertifikat des Controllers, beim Client als Authentifizierungstyp `mtls` konfiguriert), vorgelegt als `Authorization: Certificate <assertion>` oder im TLS-Handshake des optionalen nativen Listeners (`MTLS_SERVER_CERT` / `MTLS_SERVER_KEY`). Der Handshake von `/socket/agents` akzeptiert dieselben Zugangsdaten. Siehe [Authentifizierung](../features/authentication.md#controller-agent-manager-über-mtls)

### WebSocket-Gateway

Das WebSocket-Gateway verwendet eine datenbankgestützte Authentifizierung. Agenten authentifizieren sich mit ihrer UUID oder ihrem Namen und ihrem Passwort.

Ausführliche Anforderungen an die Authentifizierung finden Sie in der unten verlinkten Anwendungs- und API-Referenz.

## Rate Limiting

Die Anwendung setzt ein konfigurierbares Rate Limiting für alle API-Endpoints um, um Missbrauch zu verhindern und vor DoS-Angriffen zu schützen.

### Konfiguration

Das Rate Limiting wird über Umgebungsvariablen konfiguriert:

- **`RATE_LIMIT_ENABLED`** Rate Limiting aktivieren/deaktivieren
  - Standard: `true` in Produktion, `false` in der Entwicklung
- **`RATE_LIMIT_TTL`** Zeitfenster in Sekunden (Standard: `60`)
- **`RATE_LIMIT_LIMIT`** Maximale Anzahl von Requests pro Zeitfenster (Standard: `100`)

### Verhalten

- **Produktion**: Rate Limiting ist **standardmäßig aktiviert** (100 Requests pro 60 Sekunden)
- **Entwicklung**: Rate Limiting ist **standardmäßig deaktiviert** (bis zu 10.000 Requests pro Zeitfenster erlaubt)

## CORS-Konfiguration

Die Anwendung verwendet für den Produktivbetrieb sichere CORS-Standardwerte, um unberechtigte Cross-Origin-Requests zu verhindern.

### Konfiguration

CORS wird über die Umgebungsvariable `CORS_ORIGIN` konfiguriert:

- **`CORS_ORIGIN`** Kommagetrennte Liste erlaubter Origins
  - Ist die Variable nicht gesetzt:
    - **Produktion**: CORS ist **deaktiviert** (keine Origins erlaubt)
    - **Entwicklung**: CORS erlaubt **alle Origins** (`*`)

## Umgebungsvariablen

Die vollständige Dokumentation der Umgebungsvariablen finden Sie in der Anwendungsdokumentation und in der Umgebungskonfiguration.

**Anwendungsspezifisch:** `PORT` - Port der HTTP-API (Standard: `3000`)

- `WEBSOCKET_NAMESPACE` - Socket.IO-Namespace (Standard: `socket/agents`)
- `NODE_ENV` - Umgebungsmodus (`development` oder `production`)

**Git-Repository:** `GIT_REPOSITORY_URL` - URL des Git-Repositorys für den Workspace der Agenten

- `GIT_USERNAME` - Git-Benutzername für die Authentifizierung
- `GIT_TOKEN` - Persönliches Zugriffstoken für Git
- `GIT_PASSWORD` - Git-Passwort (Alternative zum Token)
- `GIT_PRIVATE_KEY` - Privater SSH-Schlüssel für SSH-Repositorys

Die Zugangsdaten des Workspaces werden nur für Repositorys mit dem Schema, Host und Port von `GIT_REPOSITORY_URL` verwendet (und nur dafür an die Worker übergeben); siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#konfiguration-des-git-repositorys).

**Agent-Worker:** `AGENT_CONTAINER_PIDS_LIMIT` (Standard `4096`), `AGENT_CONTAINER_MEMORY_BYTES`, `AGENT_CONTAINER_NANO_CPUS` (nicht gesetzt = unbegrenzt), `AGENT_CONTAINER_NO_NEW_PRIVILEGES` (Standard `true`), `AGENT_EXEC_MAX_OUTPUT_BYTES` (Standard 16 MiB) und `AGENT_EXEC_TIMEOUT_MS` (Standard 15 Minuten); siehe [Grenzen der Agent-Worker](../deployment/environment-configuration.md#limits-der-agent-worker).

**Kontext-MCP:** `AGENT_CONTEXT_TOKEN_SECRET` (mindestens 32 Zeichen) ist in Produktion für den Kontext-MCP erforderlich; siehe [Agent Context MCP](../deployment/environment-configuration.md#agent-context-mcp).

**OpenCode-Agent:** `OPENCODE_AGENT_DOCKER_IMAGE` - Docker-Image für OpenCode-Agent-Container (Standard: `ghcr.io/forepath/agenstra-manager-worker:latest`)

**Container-Isolation:** `AGENT_SANDBOX_RUNTIME` - Docker-Runtime der Stufe sandboxed (Standard: `runsc-systrap`)

- `AGENT_SANDBOX_SHARED_NETNS_RUNTIME` - Sandboxed-Runtime für Worker hinter einem Egress-Guard oder im Agentennetzwerk (Standard: `runsc-systrap-hostnet`)
- `AGENT_ISOLATION_SANDBOX_ENABLED` - `false` deaktiviert die Stufe sandboxed (Standard: `true`)
- `AGENT_SANDBOX_KVM_RUNTIME` - Docker-Runtime der Stufe sandboxed-kvm (Standard: `runsc-kvm`)
- `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME` - Sandboxed-kvm-Runtime für Worker hinter einem Egress-Guard oder im Agentennetzwerk (Standard: `runsc-kvm-hostnet`)
- `AGENT_ISOLATION_SANDBOX_KVM_ENABLED` - `false` deaktiviert die Stufe sandboxed-kvm (Standard: `true`)
- `AGENT_ISOLATION_MICROVM_ENABLED` - `false` deaktiviert die Stufe microvm (Standard: `true`)
- `AGENT_MICROVM_IMAGE` - MicroVM-Worker-Image (Standard: `ghcr.io/forepath/agenstra-manager-worker-microvm:latest`); verwendet für microvm-Umgebungen und die microvm-Prüfung
- `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS` - Obergrenze der microvm-Prüfung einschließlich des VM-Starts (Standard: `240000`)
- `AGENT_ISOLATION_PROBE_ENABLED` - Regelmäßige erneute Prüfung (Standard: `true`)
- `AGENT_ISOLATION_PROBE_INTERVAL_MS` - Intervall der erneuten Prüfung (Standard: `21600000`)
- `AGENT_ISOLATION_PROBE_TIMEOUT_MS` - Timeout pro Stufenprüfung (Standard: `90000`)
- `AGENT_ISOLATION_PROBE_IMAGE` - Image für die Prüfung (Standard: das Worker-Image)
- `AGENT_ISOLATION_FAILURE_THRESHOLD` - Anzahl aufeinanderfolgender Runtime-Fehler einer gVisor-Stufe, die eine erneute Prüfung auslöst (Standard: `3`)

**Pakete (optional):** `AGENSTRA_CONTRIBUTORS` - Pakete mit KI-Assistenten oder Chat-Filtern, durch Kommas getrennt

- `AGENSTRA_CONTRIBUTORS_CONFIRMED` - Prüfsummen von Paketen ohne vertrauenswürdige Signatur, die laufen dürfen
- `CONTRIBUTOR_TRUSTED_KEYS` - Öffentliche Schlüssel von Herausgebern, deren Pakete ohne Rückfrage laufen
- `DYNAMIC_CHAT_FILTERS` - Zusätzliche Pakete für Chat-Filter (ältere Variable, funktioniert weiterhin)
- `DYNAMIC_PROVIDER_PLUGIN_PATH` / `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Nach dem Build eingehängte Plugins und Installation beim Start

Der Agent-Manager hat keine Seite für Pakete. Er lässt jedes Paket aus, das weder eine vertrauenswürdige Signatur noch eine bestätigte Prüfsumme hat. Sein Protokoll nennt das Paket und die Prüfsumme.

Siehe [Pakete](../features/packages.md) und [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md).

## Datenbank einrichten

Die Anwendung verwendet TypeORM und benötigt eine konfigurierte Datenbankverbindung. Die Anforderungen an die Datenbank und das Entitätsschema finden Sie in der Anwendungsdokumentation.

## Docker-Bereitstellung

Die Anwendung enthält Dockerfiles für die Bereitstellung in Containern:

```bash
# Build API container
nx docker:api agenstra-backend-agent-manager

# Build worker container
nx docker:worker agenstra-backend-agent-manager

```

### Container ausführen

**Wichtig**: Wenn Sie den API-Container ausführen, müssen Sie den Docker-Socket einhängen, damit die Docker-in-Docker-Funktionen für die Verwaltung der Agent-Container verfügbar sind:

```bash
# Run with docker-compose (recommended)
cd apps/agenstra/backend-agent-manager
docker compose up -d

# Or run directly with Docker socket mount
docker run -v /var/run/docker.sock:/var/run/docker.sock \
  -p 3000:3000 \
  -e CORS_ORIGIN="https://agenstra.com" \
  -e RATE_LIMIT_ENABLED=true \
  -e RATE_LIMIT_LIMIT=100 \
  agenstra-backend-agent-manager:api
```

Ohne das Mount `/var/run/docker.sock` kann die Anwendung keine Agent-Container verwalten, denn die im Container installierte Docker-CLI kann dann nicht mit dem Docker-Daemon des Hosts kommunizieren.

Behandeln Sie den Zugriff auf den Socket als **hochprivilegiert** auf dem Host. Das API-Image läuft als **`agenstra`** (nicht als root); beim Start gleicht der Entrypoint die `docker`-Gruppe des Containers an die GID des Sockets an und startet dann Node. Passt der Standardwert nicht zu `stat -c '%g' /var/run/docker.sock`, bauen Sie das Image mit einer zu Ihrem Host passenden `DOCKER_GID` neu.

### Container-Images und Sicherheit

| Image                            | Benutzer           | Registry (Standard)                        | Hinweise                                                                                                                 |
| -------------------------------- | ------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| **API** (`Dockerfile.api`)       | `agenstra` (10001) | `ghcr.io/forepath/agenstra-manager-api`    | HTTP + WebSocket; Docker-CLI + Socket-Mount; Entrypoint startet als root, gleicht die GID an und gibt dann die Rechte ab |
| **Worker** (`Dockerfile.worker`) | `agenstra`         | `ghcr.io/forepath/agenstra-manager-worker` | OpenCode-Workloads; Workspace unter `/app`; Zugangsdaten in `/home/agenstra`                                             |

Die Bind Mounts pro Agent (Host `/opt/agents/{uuid}`) und das schreibgeschützte `/opt/agents` → `/opt/workspace` sind unter **[Sicherheit der Container-Images](../security/container-images.md)** dokumentiert.

Secrets für die Konfiguration gehören zum Zeitpunkt der Bereitstellung in die Umgebung, nicht in die Standardwerte des Images. Images überschreiben Sie über die Variablen `OPENCODE_AGENT_*` (siehe [Umgebungskonfiguration](../deployment/environment-configuration.md)). Stellen Sie bei einem Upgrade API- und Worker-Tags aus **demselben Release** bereit.

## Checkliste für die Bereitstellung in Produktion

Stellen Sie vor der Bereitstellung in Produktion Folgendes sicher:

- `NODE_ENV=production` ist gesetzt
- `CORS_ORIGIN` ist mit Ihrer bzw. Ihren Produktionsdomain(s) konfiguriert
- `RATE_LIMIT_ENABLED=true` (oder nicht gesetzt; in Produktion ist der Standard `true`)
- `RATE_LIMIT_LIMIT` ist auf einen für Ihren Anwendungsfall passenden Wert gesetzt
- `STATIC_API_KEY` oder die OIDC-Einstellungen sind konfiguriert
- Die Datenbank-Zugangsdaten sind sicher
- Der Docker-Socket ist für die Container-Verwaltung korrekt eingehängt
- Manager-API- und Worker-Images haben passende Release-Tags
- Die Berechtigungen von `/opt/agents` auf dem Host passen zur UID **10001** (siehe [Sicherheit der Container-Images](../security/container-images.md))
- Die GID der `docker`-Gruppe auf dem Host entspricht der `DOCKER_GID` des Images (oder das Image wurde mit dem richtigen `--build-arg` neu gebaut)

## Weiterführende Dokumentation

- **[Agentenverwaltung](../features/agent-management.md)** Anleitung zur Agentenverwaltung
- **[WebSocket-Kommunikation](../features/websocket-communication.md)** Anleitung zur WebSocket-Kommunikation
- **[Deployments](../features/deployment.md)** CI/CD-Konfiguration und Betrieb
- **[Nachrichtenfilter](../features/message-filters.md)** Geschichtete Filter für Chat-Nachrichten
- **[Egress-Filterung](../features/egress-filtering.md)** Filterung des Web-Traffics pro Umgebung
- **[Container-Isolationsstufen](../features/container-isolation.md)** Umgebungen mit Standard (`runc`), gVisor-Sandbox, gVisor auf KVM und microVM
- **[Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md)** Eigene Agenten- und Filter-Provider
- **[Backend Agent Controller](./backend-agent-controller.md)** Steuerungsebene und Proxy-Pfade, die die Konsole nutzt
- **[Bereitstellungsleitfaden](../deployment/production-checklist.md)** Anleitung für die Bereitstellung in Produktion

## Lizenz

Diese Anwendung steht unter der **GNU Affero General Public License v3.0 (AGPL-3.0)**.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

---

_Ausführliche technische Spezifikationen finden Sie in der unten verlinkten Anwendungs- und API-Referenz._
