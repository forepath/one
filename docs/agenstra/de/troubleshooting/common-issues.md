<!-- nav: Häufige Probleme -->

# Häufige Probleme

Häufige Probleme im Agenstra-System und ihre Lösungen.

## Verbindungsprobleme

### Keine Verbindung zum Backend

**Symptome**: Das Frontend kann keine Verbindung zur Backend-API herstellen

**Lösungen**:

- Prüfen Sie, ob das Backend läuft: `nx serve agenstra-backend-agent-controller`
- Prüfen Sie die API-URL in der Frontend-Konfiguration: `API_URL=http://localhost:3100`
- Stellen Sie sicher, dass die CORS-Konfiguration den Origin des Frontends erlaubt
- Prüfen Sie die Firewall-Regeln

### WebSocket-Verbindung schlägt fehl

**Symptome**: Die WebSocket-Verbindung schlägt fehl oder bricht häufig ab

**Lösungen**:

- Prüfen Sie die WebSocket-URL: `WEBSOCKET_URL=http://localhost:3100/socket/clients`
- Stellen Sie sicher, dass der WebSocket-Port nicht blockiert ist
- Stellen Sie sicher, dass CORS WebSocket-Verbindungen erlaubt
- Prüfen Sie die Netzwerkverbindung

## Probleme bei der Authentifizierung

### Fehler „Unauthorized“

**Symptome**: API-Requests liefern 401 Unauthorized

**Lösungen**:

- Prüfen Sie, ob API-Schlüssel, Sitzungs-JWT oder OIDC-Access-Token gültig sind
- Prüfen Sie, ob das Token abgelaufen ist
- Prüfen Sie die Authentifizierungskonfiguration
- Sehen Sie sich die Authentifizierungs-Logs an

### OIDC- / SAML-Authentifizierung schlägt fehl

**Symptome**: Weiterleitungsschleifen bei der Anmeldung, `401 Invalid or expired token` oder SAML-Callback mit `error=saml_failed`

**Lösungen**:

- OIDC: `OIDC_ISSUER` muss exakt dem `iss` des Tokens entsprechen (auch der `issuer` des Discovery-Dokuments muss übereinstimmen); verwenden Sie `OIDC_DISCOVERY_URL`, wenn die API den IdP unter einem anderen Hostnamen erreicht
- OIDC: Mit `OIDC_TOKEN_VALIDATION=ONLINE` (Standard) muss der IdP einen Introspection-Endpunkt bereitstellen und `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` akzeptieren; andernfalls verwenden Sie `OFFLINE`
- OIDC: Prüfen Sie, ob `OIDC_AUDIENCE` / `OIDC_AUTHORIZED_PARTIES` zu `aud` / `azp` des Tokens passen und ob die Redirect-URIs des Konsolen-Clients die URL der Konsole enthalten
- SAML: Prüfen Sie `SAML_IDP_CERT` und `SAML_IDP_ISSUER` und ob der IdP Assertions oder Responses signiert, eine persistente (keine transiente) NameID verwendet und an `SAML_SP_ACS_URL` sendet; die Backend-Logs enthalten den Grund der Ablehnung
- `AUTHENTICATION_METHOD=keycloak` schlägt beim Start fehl: Wechseln Sie auf `oidc` (siehe Dokumentation zur Authentifizierung, „Migrating from keycloak“)

## Probleme mit Containern

### Editor-Terminal schlägt fehl, obwohl der Agent-Container läuft

**Symptome**: `createTerminal` liefert `TERMINAL_ERROR`, der Agent-Container läuft aber.

**Lösungen**:

- Prüfen Sie, ob OpenCode im Worker fehlerfrei läuft (`GET /global/health` auf dem OpenCode-Port, Standard 4096).
- Stellen Sie das Worker-Image neu bereit, wenn es älter ist als die PTY-Unterstützung von OpenCode (`/pty`-Routen).
- Prüfen Sie die Logs des Agent-Managers auf Fehler beim Erstellen des OpenCode-PTY oder bei WebSockets.

### Zugriff auf den Docker-Socket verweigert

**Symptome**: Der Agent-Manager kann nicht auf den Docker-Socket zugreifen

**Lösungen**:

- Prüfen Sie die Berechtigungen des Docker-Sockets: `ls -l /var/run/docker.sock`
- Fügen Sie den Benutzer der Gruppe docker hinzu: `sudo usermod -aG docker $USER`
- Starten Sie den Docker-Dienst neu
- Prüfen Sie den Mount des Docker-Sockets in docker-compose.yaml

### Erstellen des Agent-Containers schlägt fehl

**Symptome**: Agent-Container lassen sich nicht erstellen

**Lösungen**:

- Prüfen Sie, ob Docker läuft: `docker ps`
- Prüfen Sie, ob der Docker-Socket eingebunden ist
- Sehen Sie sich die Container-Logs an
- Prüfen Sie, ob das Agent-Image verfügbar ist
- Prüfen Sie die Ressourcengrenzen der Container

### Isolationsstufe „Sandboxed“ nicht verfügbar oder Erstellung abgelehnt

**Symptome**: Die Option **Sandboxed (gVisor)**, **Sandboxed (gVisor auf KVM)** oder **MicroVM (KVM)** ist im Dialog **Umgebung anlegen** deaktiviert (oder fehlt); die Erstellung schlägt mit `409 Conflict`, `503 Service Unavailable` oder „The sandboxed (gVisor) container could not be started“ / „The sandboxed-kvm (gVisor on KVM) container could not be started“ / „The microvm (KVM microVM) container could not be started“ fehl

**Lösungen**:

- Prüfen Sie den Fehlercode: `GET /api/clients/:id/isolation` (oder `GET /api/isolation` auf dem Manager)
- `E_RUNTIME_NOT_REGISTERED`: Bereiten Sie den Host vor (`sudo apps/agenstra/backend-agent-manager/host/agenstra-gvisor.sh check` / `install`), prüfen Sie, ob `docker info --format '{{json .Runtimes}}'` `runsc-systrap` (oder Ihre `AGENT_SANDBOX_RUNTIME`) auflistet, und klicken Sie dann auf **Isolation erneut prüfen**
- `E_DISABLED_BY_ADMIN`: `AGENT_ISOLATION_SANDBOX_ENABLED=false` (oder `AGENT_ISOLATION_SANDBOX_KVM_ENABLED=false` / `AGENT_ISOLATION_MICROVM_ENABLED=false`) ist auf dem Manager gesetzt
- Sandboxed-kvm `unsupported`: Der Host hat kein `/dev/kvm` (üblich bei VMs von Hetzner Cloud / DigitalOcean), oder `runsc-kvm` / `runsc-kvm-hostnet` sind nicht registriert; prüfen Sie die Zeile `KVM:` in der Ausgabe von `agenstra-gvisor.sh check`. KVM erfordert Bare Metal oder verschachtelte Virtualisierung
- `E_KVM_UNAVAILABLE`: Die KVM-Plattform kann `/dev/kvm` nicht öffnen; laden Sie `kvm` / `kvm_intel` / `kvm_amd`, prüfen Sie die Geräteberechtigungen und führen Sie `agenstra-gvisor.sh install` erneut aus
- `E_RUNTIME_MISCONFIGURED`: Eine gVisor-Runtime ist mit der falschen Plattform oder dem falschen Netzwerkmodus registriert (z. B. die Guard-Runtime ohne `--network=host` oder `runsc-kvm` ohne `--platform=kvm`), oder `sandboxed-kvm` verwendet den Runtime-Namen einer anderen Stufe. Führen Sie `agenstra-gvisor.sh install` erneut aus oder korrigieren Sie `/etc/docker/daemon.json`.
- `E_MANAGER_UNSUPPORTED` nur bei sandboxed-kvm oder microvm: Der Agent-Manager ist älter als diese Stufe; aktualisieren Sie ihn
- MicroVM `unsupported` mit `E_KVM_UNAVAILABLE`: kein `/dev/kvm` auf dem Host (gleiche Voraussetzungen wie bei sandboxed-kvm); `E_MICROVM_IMAGE_UNSUPPORTED`: `AGENT_MICROVM_IMAGE` ist kein microVM-Worker-Image dieses Releases; `E_MICROVM_BOOT_FAILED`: Die Prüf-microVM ist nicht gestartet (der Grund zeigt die letzten Zeilen des Launchers; erhöhen Sie `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS` bei tiefer Verschachtelung)
- `409` beim Erstellen: Die Fähigkeiten des Hosts haben sich geändert, während der Dialog geöffnet war (veraltete Revision), oder die Stufe ist nicht mehr bereit; öffnen Sie den Dialog erneut und bestätigen Sie die Stufe noch einmal
- `503` beim Erstellen: Die Standard-Baseline mit `runc` ist fehlgeschlagen (`E_DOCKER_BASELINE_UNAVAILABLE`, `E_RUNC_PROBE_FAILED`); prüfen Sie Docker und das Worker-Image
- Startfehler bei gVisor und microVM werden nie auf einer schwächeren Stufe wiederholt (microvm nicht auf einer gVisor-Stufe, sandboxed-kvm nicht auf sandboxed oder `runc`, sandboxed nicht auf `runc`). Versuchen Sie es erneut oder legen Sie die Umgebung mit der Stufe **Standard** an, wenn die Workload Funktionen benötigt, die gVisor nicht unterstützt (`io_uring`, KVM, Docker-in-Docker, `iptables` innerhalb der Sandbox)
- Siehe **[Container-Isolationsstufen](../features/container-isolation.md#fehlerbehebung)**

### Berechtigungsfehler im Agent-Workspace

**Symptome**: `git clone` schlägt im Worker-Container fehl; Zugriff verweigert beim Schreiben unter `/app` oder `/home/agenstra/environment`; `chown`-Fehler im Entrypoint

**Lösungen**:

- Stellen Sie sicher, dass `/opt/agents` auf dem Host existiert und für UID **10001** beschreibbar ist, oder lassen Sie den Entrypoint des Images den Bind-Mount per `chown` anpassen (bauen Sie die Worker-Images aus einem aktuellen Release neu)
- Stellen Sie sicher, dass die Images von Manager-API und Worker auf **demselben Release-Tag** stehen. Prüfen Sie die Eigentümer auf dem Host: `ls -la /opt/agents/<volume-uuid>`
- Siehe **[Sicherheit der Container-Images](../security/container-images.md#eigentümer-der-host-verzeichnisse)**

## Datenbankprobleme

### Datenbankverbindung schlägt fehl

**Symptome**: Keine Verbindung zur Datenbank möglich

**Lösungen**:

- Prüfen Sie, ob PostgreSQL läuft
- Prüfen Sie die Zugangsdaten der Datenbank
- Prüfen Sie, ob die Datenbank existiert
- Prüfen Sie den Connection-String der Datenbank
- Sehen Sie sich die Datenbank-Logs an

### Fehler bei Migrationen

**Symptome**: Datenbankmigrationen schlagen fehl

**Lösungen**:

- Prüfen Sie die Datenbankverbindung
- Prüfen Sie, ob der Datenbankbenutzer die nötigen Berechtigungen hat
- Sehen Sie sich die Migrations-Logs an
- Prüfen Sie, ob Migrationen miteinander in Konflikt stehen
- Prüfen Sie das Datenbankschema

## WebSocket-Probleme

### Events kommen nicht an

**Symptome**: WebSocket-Events erreichen das Frontend nicht

**Lösungen**:

- Prüfen Sie, ob die WebSocket-Verbindung aufgebaut ist
- Prüfen Sie, ob der Client-Kontext gesetzt ist
- Prüfen Sie, ob die Weiterleitung der Events funktioniert
- Sehen Sie sich die WebSocket-Logs an
- Prüfen Sie, ob es Probleme bei der Neuverbindung gibt

### Chat-Verlauf wird nicht wiederhergestellt

**Symptome**: Der Chat-Verlauf wird nach einer Neuverbindung nicht wiederhergestellt

**Lösungen**:

- Prüfen Sie, ob der Agent-Login wiederhergestellt wird
- Prüfen Sie, ob der Chat-Verlauf in der Datenbank gespeichert ist
- Überprüfen Sie die Logik für die Neuverbindung
- Prüfen Sie die Logik zum Verwerfen von Events

## Fehler bei Dateioperationen

### Dateien lassen sich nicht lesen

**Symptome**: Lesevorgänge auf Dateien schlagen fehl

**Lösungen**:

- Prüfen Sie, ob der Agent-Container läuft
- Prüfen Sie, ob der Dateipfad korrekt ist
- Prüfen Sie die Dateiberechtigungen im Container
- Sehen Sie sich die Container-Logs an

### Dateien lassen sich nicht schreiben

**Symptome**: Schreibvorgänge auf Dateien schlagen fehl

**Lösungen**:

- Prüfen Sie, ob der Agent-Container läuft
- Prüfen Sie die Dateiberechtigungen im Container
- Prüfen Sie, ob das Volume des Containers beschreibbar ist
- Sehen Sie sich die Container-Logs an

## Probleme mit Rate Limits

### Fehler „Too Many Requests“

**Symptome**: Die API liefert 429 Too Many Requests

**Lösungen**:

- Erhöhen Sie das Rate Limit: `RATE_LIMIT_LIMIT=200`
- Vergrößern Sie das Zeitfenster: `RATE_LIMIT_TTL=120`
- Deaktivieren Sie Rate Limiting in der Entwicklung: `RATE_LIMIT_ENABLED=false`
- Überprüfen Sie die Konfiguration der Rate Limits

## CORS-Probleme

### CORS-Fehler im Browser

**Symptome**: CORS-Fehler in der Browser-Konsole

**Lösungen**:

- Prüfen Sie, ob `CORS_ORIGIN` korrekt gesetzt ist
- Prüfen Sie, ob der Origin des Frontends zur CORS-Konfiguration passt
- Prüfen Sie, ob CORS im Produktivbetrieb aktiviert ist
- Überprüfen Sie die CORS-Konfiguration

## Weiterführende Dokumentation

- **[Debugging-Leitfaden](./debugging-guide.md)**: Debugging-Strategien
- **[Container-Isolationsstufen](../features/container-isolation.md)**: Umgebungen mit sandboxed (gVisor), sandboxed-kvm (gVisor auf KVM) und microvm (KVM-microVM)
- **[Bereitstellungsleitfaden](../deployment/README.md)**: Fehlerbehebung bei der Bereitstellung

---

_Detailliertere Hinweise zum Debugging finden Sie im [Debugging-Leitfaden](./debugging-guide.md)._
