<!-- nav: Agentenverwaltung -->

# Agentenverwaltung

Mit der Agentenverwaltung legen Sie KI-Agenten an, die in Docker-Containern laufen, verwalten sie und arbeiten mit ihnen.

## Übersicht

Agenten sind KI-gestützte Einheiten, die in Docker-Containern laufen. Jeder Agent hat:

- **Eindeutige ID** (UUID)
- **Name** und optionale Beschreibung
- **Agententyp** (z. B. `opencode`)
- **Container**: Docker-Container, in dem der Agent ausgeführt wird
- **Zugangsdaten**: Passwort für die WebSocket-Authentifizierung
- **Workspace**: in den Container geklontes Git-Repository (per Bind-Mount aus dem Host-Pfad `/opt/agents/{uuid}` eingebunden; der Pfad hängt vom Agententyp ab, siehe [Sicherheit der Container-Images](../security/container-images.md))
- Initialisierung bzw. Klonen des Repositorys und die Git-Zugangsdatendateien werden als Benutzer `agenstra` des Workers vorbereitet. Die Vorbereitung prüft die Exit-Codes der Befehle: Fehler bei Authentifizierung, Host-Schlüssel oder Klonen brechen das Anlegen ab, statt eine einsatzbereite Umgebung mit leerem Workspace zu melden. Plattform-Skills werden außerhalb von `/app` installiert; das Verzeichnis `.opencode` des Repositorys bleibt unverändert.

## Einen Agenten anlegen

1. Wählen Sie einen Workspace in der Workspace-Liste aus.
2. Klicken Sie auf „Umgebung anlegen“ (die Schaltfläche **+** über der Umgebungsliste).
3. Geben Sie die Details der Umgebung ein:
   - **Name**: ein aussagekräftiger Name für den Agenten
   - **Beschreibung**: optionale Beschreibung
   - **Container-Isolation**: `MicroVM (KVM)` und `Sandboxed (gVisor auf KVM)` (nur, wenn der Workspace-Host die Stufe meldet), `Sandboxed (gVisor)` oder `Standard-Docker`. Die stärkste Stufe, die auf dem Workspace-Host bereit ist, ist vorausgewählt; nicht verfügbare Stufen sind mit Begründung deaktiviert. Wählen Sie eine schwächere Stufe als empfohlen, müssen Sie dies bestätigen (siehe [Container-Isolationsstufen](./container-isolation.md))
4. Klicken Sie auf „Erstellen“.

Das System:

- legt den Agenten im entfernten Agent Manager an
- erzeugt ein sicheres Passwort
- prüft die Isolationsstufe gegen die aktuellen Fähigkeiten des Hosts (veraltete oder nicht verfügbare Auswahlen werden mit `409` abgelehnt, nie herabgestuft)
- erstellt einen Docker-Container für den Agenten auf der Runtime der gewählten Stufe (`runc`, gVisor `runsc-systrap` oder gVisor auf KVM `runsc-kvm`; hinter einem Egress-Guard oder im Agent-Netzwerk die `-hostnet`-Varianten) bzw. für `microvm` einen Launcher-Container des microVM-Worker-Images auf `runc`, der den Worker als KVM-microVM startet
- klont das Git-Repository (sofern konfiguriert) in den Container
- speichert die Zugangsdaten im Controller für die automatische Anmeldung
- gibt die Details des Agenten einschließlich des Passworts zurück

**Wichtig**: Speichern Sie das Passwort! Sie benötigen es, um sich per WebSocket beim Agenten zu authentifizieren (auch wenn das System dies automatisch übernimmt).

## Lebenszyklus eines Agenten

### Anlegen

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant D as Docker
    participant G as Git

    U->>AC: Agent anlegen
    AC->>AM: GET /api/isolation
    AC->>AC: Isolationsstufe prüfen
    AC->>AM: POST /api/agents
    AM->>AM: Isolationsstufe erneut prüfen
    AM->>AM: Passwort erzeugen
    AM->>D: Container erstellen (Runtime der Stufe)
    D-->>AM: Container erstellt
    AM->>G: Repository klonen
    G-->>AM: Repository geklont
    AM->>AM: Agent speichern
    AM-->>AC: Agent angelegt (mit Passwort)
    AC->>AC: Zugangsdaten speichern
    AC-->>U: Agent angelegt
```

### Fortschritt der Bereitstellung

Das Anlegen einer Umgebung und Aktualisierungen, die eine geänderte Umgebung auf ihren Container anwenden (Änderungen an Umgebungsvariablen, Overrides der Workspace-Konfiguration einschließlich Massenaktualisierungen, Synchronisation der OpenCode-Konfiguration), melden ihren Fortschritt live:

- Der Agent Manager verfolgt jede Operation (`create` / `update`) mit einem aktuellen **Schritt** (z. B. `pullingImage`, `creatingContainer`, `restartingContainer`, `waitingForHealthy`) und einem **Prozentwert** für den Gesamtfortschritt. Image-Pulls melden den tatsächlichen Fortschritt beim Herunterladen und Entpacken der Layer.
- Aktualisierungen von Containern mit der [eingebundenen Umgebung](#umgebungsvariablen) melden `queued` → `restartingContainer` → `waitingForHealthy` → `finalizing`, zusätzlich `restoringGitCredentials` vor `finalizing`, wenn sich Git-Zugangsdaten geändert haben. Die einmalige Migration eines Legacy-Containers meldet stattdessen `summarizingContext` → `recreatingContainer` → `restoringGitCredentials`.
- Der Fortschritt wird als `environmentProgress` im Manager-Namespace `socket/agents` gesendet (über `socket/clients` an die Konsole weitergeleitet) und steht als Snapshot über `GET /api/clients/:id/agents/progress` zur Verfügung, damit er sofort angezeigt werden kann, wenn ein Workspace ausgewählt wird.
- Socket-Aktualisierungen, die während des Ladens des Snapshots eintreffen, haben Vorrang, einschließlich abgeschlossener bzw. fehlgeschlagener Operationen und neuer Operationen, die im Snapshot fehlen. Erneutes Auswählen oder Verbinden bricht ältere Snapshot-Requests für diesen Workspace ab und entfernt veraltete Operationen.
- Für nicht ausgewählte Workspaces nimmt der Controller laufende Operationen in `statusSnapshot` / `statusPatch` (`environmentProgress`) von `socket/status` auf und fragt häufiger ab (`STATUS_PROVISIONING_POLL_INTERVAL_MS`), solange Operationen laufen.
- Die Konsole zeigt bei jeder Umgebung einen `fpc-progress`-Balken mit dem aktuellen Schritt (und Platzhalterzeilen für Umgebungen, die noch angelegt werden) sowie beim Workspace-Eintrag einen gestapelten Balken (ein Segment pro Umgebung). Die Balken verschwinden, sobald die Operation abgeschlossen oder fehlgeschlagen ist.
- Solange die Schaltfläche **Erstellen** / **Speichern** in den Umgebungsdialogen lädt, wird davor derselbe Balken (Operation, Schritt und Prozentwert) angezeigt. Neue Umgebungen werden über ihren Namen zugeordnet, bis sie eine ID haben.

### Container-Isolation

Jede Umgebung läuft mit einer Isolationsstufe, die beim Anlegen festgelegt wird:

- **`standard`**: die Standard-Runtime `runc` von Docker (teilt sich den Kernel mit dem Host). Umgebungen, die vor Einführung der Isolationsstufen angelegt wurden, sind `standard`.
- **`sandboxed`**: gVisor (`runsc`, Plattform `systrap`). Wird nur angeboten, wenn die Runtime auf dem Host registriert ist und die Prüfung des Managers besteht.
- **`sandboxed-kvm`**: gVisor auf seiner KVM-Plattform (`runsc --platform=kvm`). Wird nur angeboten, wenn der Host `/dev/kvm` bereitstellt, die Runtime registriert ist und die Prüfung besteht. Vorausgewählt, wenn die Stufe bereit ist und microvm nicht.
- **`microvm`**: Der Worker läuft als virtuelle KVM-Maschine mit eigenem Gast-Kernel (libvirt / QEMU in einem gehärteten Launcher-Container des microVM-Worker-Images). Wird nur angeboten, wenn der Host `/dev/kvm` bereitstellt und eine Test-microVM die Prüfung besteht. Vorausgewählt, wenn die Stufe bereit ist.

Die Stufe und die Art ihrer Auswahl (automatisch, vom Benutzer bestätigt, vom Benutzer überschrieben, auswählender Benutzer, Revision der Fähigkeiten) werden in Agent-Antworten als `isolation` zurückgegeben und in der Konsole als Badge angezeigt. Kann ein sandboxed- oder sandboxed-kvm-Container bzw. eine microVM nicht gestartet werden, schlägt das Anlegen fehl (`400`, `code: E_ISOLATION_RUNTIME_FAILED`) und wird **nicht** mit einer schwächeren Stufe wiederholt. Siehe [Container-Isolationsstufen](./container-isolation.md).

### Authentifizierung

Agenten authentifizieren sich per WebSocket mit ihrer UUID oder ihrem Namen und ihrem Passwort:

```typescript
socket.emit('login', {
  agentId: 'agent-uuid-or-name',
  password: 'agent-password',
});
```

Wenn Sie im Frontend einen Agenten auswählen, übernimmt das System die Authentifizierung automatisch.

### Container-Verwaltung

- **Erstellung des Containers**: automatisch beim Anlegen des Agenten
- **Lebenszyklus des Containers**: wird vom Agent Manager verwaltet
- **Container-Logs**: werden in Echtzeit per WebSocket gestreamt
- **Container-Statistiken**: CPU-, Arbeitsspeicher- und Netzwerkstatistiken

### Löschen

Wenn ein Agent gelöscht wird:

1. Der Docker-Container wird gestoppt und entfernt (zusammen mit seinem verwalteten Umgebungs-Volume).
2. Die Agenten-Entität wird aus der Datenbank gelöscht.
3. Die gespeicherten Zugangsdaten werden aus dem Controller gelöscht.
4. Alle zugehörigen Daten werden entfernt.

## Agententypen

**OpenCode** ist der eingebaute KI-Assistent. Jeder Agent speichert `agentType: opencode` für Metriken und Verlauf.

### Verfügbare Typen

- **`opencode`** (eingebaut): OpenCode über die HTTP-API (`opencode serve` im Worker-Container)

Der Provider meldet seine Fähigkeiten (einschließlich Chat/Streaming/Tools/Rückfragen) in der Manager-Konfiguration und in den Antworten zum Agentenprofil.

### Neue Agententypen hinzufügen

Pakete können den Agent-Manager um weitere KI-Assistenten und Chat-Filter ergänzen, siehe [Pakete entwickeln](./building-packages.md) und [Pakete](./packages.md). Neue Agenten werden bisher immer mit dem Typ `opencode` angelegt. `DYNAMIC_AGENT_PROVIDERS` wird nicht mehr gelesen, `DYNAMIC_CHAT_FILTERS` funktioniert weiterhin, siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md).

## Operationen auf Agenten

### Agenten anzeigen

- Alle Agenten eines Clients auflisten
- Details eines Agenten einschließlich des Container-Status anzeigen
- Agententyp und Konfiguration einsehen

### Agenten bearbeiten

1. Öffnen Sie in der Umgebungsliste das Zeilenmenü der Umgebung.
2. Klicken Sie auf „Bearbeiten“ (öffnet den Dialog **Umgebung bearbeiten**).
3. Ändern Sie die Details der Umgebung (Name, Beschreibung).
4. Klicken Sie auf „Speichern“.

### Agenten löschen

1. Öffnen Sie in der Umgebungsliste das Zeilenmenü der Umgebung.
2. Klicken Sie auf „Löschen“.
3. Bestätigen Sie das Löschen im Dialog **Umgebung löschen**.

**Warnung**: Dadurch wird der Agent gelöscht, der Container gestoppt und entfernt, und alle zugehörigen Daten werden gelöscht.

## Arbeiten mit dem Container

### Chat

Senden Sie Nachrichten über die Chat-Oberfläche an Agenten. Die Konsole nutzt die WebSocket-Chat-Ereignisse unverändert. Intern spricht der Agent Manager im Worker-Container mit der HTTP-API von OpenCode (`opencode serve`) und bildet Sitzungen und Ereignisse auf das bestehende Chat-Ereignismodell ab.

### Terminal

Das Terminal des Editors nutzt dieselben weitergeleiteten Socket.IO-Ereignisse (`createTerminal`, `terminalInput`, `terminalOutput`, `terminalResize`, `closeTerminal`). Der Agent Manager erstellt im Worker ein OpenCode-PTY (kein TTY per Docker-Exec), streamt die Ein- und Ausgabe über den OpenCode-WebSocket und leitet die Bytes ohne clientseitige Zeilenpufferung an die xterm-Instanz der Konsole weiter. Lässt `createTerminal` den Wert `shell` weg, wählt OpenCode die Shell aus `config.shell` des Workers (oder seine bevorzugte erkannte Shell); ein expliziter `shell`-Wert überschreibt das.

Terminal-Sitzungs-IDs gelten nur für die WebSocket-Verbindung, die sie erstellt hat. Eine mit `createTerminal` gesendete `sessionId` darf nur aus Buchstaben, Ziffern, `_` und `-` bestehen (höchstens 256 Zeichen); sie identifiziert das Terminal nur innerhalb dieser Verbindung, sodass ein Client kein Terminal einer anderen Verbindung ansprechen, ersetzen oder schließen kann.

### Dateioperationen

Lesen, schreiben, anlegen und löschen Sie Dateien im Workspace des Agent-Containers.

### Versionsverwaltung

Führen Sie Git-Operationen (Status, Branches, Commit, Push, Pull) im Workspace des Agent-Containers aus.

### Container-Logs

Sehen Sie die Container-Logs in Echtzeit per WebSocket. Die Logs werden gestreamt, sobald sie entstehen.

### Container-Statistiken

Überwachen Sie die Ressourcennutzung des Containers:

- CPU-Auslastung
- Arbeitsspeichernutzung
- Netzwerk-I/O

Diese Metriken stammen vom **Agent Manager** und kommen über den per Proxy weitergeleiteten WebSocket `clients` (`containerStats`). Der Manager sendet den ersten Snapshot direkt nach der Anmeldung und danach in einem festen Intervall (Standard **15 Sekunden**). Betreiber können das Intervall auf dem Agent Manager mit `CONTAINER_STATS_SCHEDULER_INTERVAL` (Millisekunden) ändern; siehe [Umgebungskonfiguration](../deployment/environment-configuration.md).

Zu den auf dem Controller aggregierten **Nutzungsstatistiken** (Nachrichten, Filter, Entitätsereignisse) siehe [Nutzungsstatistiken](./usage-statistics.md).

### Starten, Stoppen und Neustarten

Über die Konsole (via Controller) oder per HTTP auf dem Manager können Sie einen gestoppten Container starten, einen laufenden stoppen oder ihn neu starten, damit bestimmte Konfigurationsänderungen wirksam werden. Die genauen Pfade finden Sie unter [Anwendung Backend Agent Manager](../applications/backend-agent-manager.md) und [Anwendung Backend Agent Controller](../applications/backend-agent-controller.md) (per Proxy weitergeleitete Routen).

### Umgebungsvariablen

Umgebungsvariablen eines Agenten werden auf dem **Agent Manager** gespeichert und auf den Docker-Container des Agenten angewendet. Sie verwalten sie in der Konsole oder über die HTTP-API (Pfade des Managers oder per Proxy weitergeleitete Pfade des Controllers pro Client).

**Eingebundene Umgebung (ohne Löschen des Containers).** Worker-Images mit dem Label `io.agenstra.environment-mount="1"` erhalten ihre Umgebung über eine verwaltete Datei statt über `Config.Env` von Docker:

- Beim Anlegen bindet der Manager ein benanntes Docker-Volume pro Agent (`agenstra-env-<id>`) unter `/etc/agenstra/environment` ein und schreibt `environment` (durch NUL getrennte Einträge `KEY=VALUE`, gehört Root, Modus `0600`), bevor der Container startet.
- Der Entrypoint des Workers lädt diese Datei und startet OpenCode, den Desktop-/VNC-Stack und deren Kindprozesse mit den Einträgen als **echte Umgebungsvariablen des Prozesses**. Der Root-Teil des Entrypoints selbst läuft nie mit diesen Variablen.
- Ändern sich Umgebungsvariablen, Overrides der Workspace-Konfiguration oder Netzwerk-/Provider-Secrets von OpenCode, schreibt der Manager die Datei neu und **startet den Container an Ort und Stelle neu**. Container-ID, beschreibbarer Layer (z. B. außerhalb von `/app` installierte Pakete) und der Sitzungsspeicher von OpenCode bleiben erhalten. Es wird keine Zusammenfassung der Konversation erzeugt, und die gespeicherte Container-ID ändert sich nicht.
- Nach dem Neustart verwirft der Manager zwischengespeicherte OpenCode-Verbindungen, wartet, bis OpenCode betriebsbereit ist, und bindet den Datei-Watcher des Workspaces erneut an.
- Workspace-weite Git-Zugangsdaten des Agent Managers werden nur an Umgebungen übergeben, deren Repository auf dem Host der `GIT_REPOSITORY_URL` des Managers liegt. Ein solches Repository wird ohne Zugangsdaten geklont, daher lassen sich beim Anlegen nur öffentliche Repositorys klonen; um zu pushen (oder später zu pullen), setzen Sie hier die eigenen Werte `GIT_USERNAME` / `GIT_TOKEN` oder `GIT_PRIVATE_KEY` des Agenten. Wird die `GIT_REPOSITORY_URL` eines Agenten auf einen anderen Host geändert, werden die Workspace-weiten Zugangsdaten für diesen Host nicht in seine `.netrc` bzw. `~/.ssh` geschrieben.
- Git-Zugangsdaten (`GIT_PRIVATE_KEY`, `GIT_USERNAME`, `GIT_TOKEN`/`GIT_PASSWORD`, `GIT_REPOSITORY_URL`) liest Git nicht aus der Umgebung. Sie werden als Dateien im Container abgelegt (`~/.ssh/<key>` plus `known_hosts` oder `~/.netrc`). Ändert sich einer dieser Werte, schreibt der Manager diese Dateien nach dem Neustart aus der neuen Umgebung des Containers neu, sodass ein rotierter SSH-Schlüssel oder ein neues Token wirksam wird, ohne den Container zu löschen. `.netrc` wird von Agenstra verwaltet und vollständig ersetzt; ein unbekannter Host-Schlüssel wird nur einmal zu `known_hosts` hinzugefügt. Ein Schlüssel eines anderen Typs wird neben die vorherige Schlüsseldatei geschrieben (z. B. `id_ed25519` neben `id_rsa`), die nicht entfernt wird. Schlägt die Wiederherstellung der Dateien fehl, wird das protokolliert, die Aktualisierung schlägt aber nicht fehl.
- Befehle, die der Manager per `docker exec` ausführt (Terminal, Git, Dateioperationen), erhalten dieselbe effektive Umgebung.
- Werte werden **unverändert** übergeben (ohne Shell-Quoting oder Escaping). Secrets sind in `docker inspect` nicht mehr sichtbar (`Config.Env` enthält nur die Standardwerte des Images).
- Variablennamen müssen `^[A-Za-z_][A-Za-z0-9_.-]*$` entsprechen. Andere Namen (z. B. exportierte Shell-Funktionen wie `BASH_FUNC_name%%`) werden mit einer Warnung übersprungen und gelangen nie in den Container.

**Vorrang und Entfernen.** Variablen auf Agentenebene haben Vorrang vor Overrides der Workspace-Konfiguration und Netzwerk-/Provider-Secrets von OpenCode mit demselben Namen. Ersetzt eine Agentenvariable einen solchen Wert, merkt sich der Manager den ersetzten Wert (verschlüsselt im Agentendatensatz). Workspace-Overrides und Änderungen an Secrets für diesen Namen aktualisieren dann nur den gemerkten Wert und starten den Container nicht neu. Wird die Agentenvariable gelöscht oder umbenannt, stellt der Manager den gemerkten Wert wieder her oder entfernt den Namen aus dem Container, wenn er vorher nicht existierte. Bei Agenten, die vor Einführung dieser Nachverfolgung angelegt wurden, entfernt das Löschen einer Variablen diese aus dem Container; ein Wert, den sie vor dem Upgrade ersetzt hat, wird nicht automatisch wiederhergestellt (Netzwerk-/Provider-Secrets von OpenCode werden bei der nächsten Synchronisation der OpenCode-Konfiguration erneut angewendet).

**Legacy-Container.** Container, die vor diesem Mechanismus angelegt wurden (oder aus Images ohne das Label stammen), erhalten Änderungen an der Umgebung weiterhin durch Neuerstellung. Die erste Änderung der Umgebung nach dem Upgrade des Worker-Images erstellt einen solchen Container **einmalig** neu und migriert seine Umgebung in das verwaltete Volume. Danach wird er nur noch neu gestartet. Da ein neu erstellter Container mit einem frischen beschreibbaren Layer startet, stellt der Manager die Git-Zugangsdatendateien nach jeder Neuerstellung erneut bereit. SSH-Schlüssel, die ältere Versionen mit maskierten Zeilenumbrüchen (teilweise doppelt maskiert) gespeichert haben, werden bei der erneuten Bereitstellung der Dateien dekodiert.

Die Umgebung eines laufenden Prozesses lässt sich von außen nicht ändern, daher startet das Anwenden einer Änderung immer die Prozesse des Containers neu. Nur der Neustart des Containers ist unvermeidbar; der Container selbst wird nie gelöscht.

CI/CD-Zugangsdaten sind keine Umgebungsvariablen: Sie gehören zu den instanzweiten Deployment-Verbindungen auf dem Controller. Siehe [Deployments](./deployment.md).

### Nachrichtenfilter

Nachrichtenfilter sind Teil der mehrstufigen Agent-Konfiguration und werden auf dem Manager pro Umgebung durchgesetzt; siehe [Nachrichtenfilter](./message-filters.md). Ausgehender Web-Traffic jeder Umgebung kann zusätzlich durch einen Egress-Guard-Sidecar gefiltert werden; siehe [Egress-Filterung](./egress-filtering.md).

## API-Endpunkte

### Agentenverwaltung

- `GET /api/clients/:id/agents` - Alle Agenten eines Clients auflisten
- `GET /api/clients/:id/agents/progress` - Laufende Operationen zum Anlegen / Aktualisieren von Umgebungen (Schritt + Prozentwert)
- `GET /api/clients/:id/agents/:agentId` - Einen einzelnen Agenten über seine UUID abrufen
- `POST /api/clients/:id/agents` - Einen neuen Agenten anlegen (optional `isolationLevel`, `capabilityRevision`; `409` bei veralteter oder nicht verfügbarer Stufe, `503`, wenn der Host keine Umgebungen ausführen kann)
- `POST /api/clients/:id/agents/:agentId` - Einen bestehenden Agenten aktualisieren
- `DELETE /api/clients/:id/agents/:agentId` - Einen Agenten löschen
- `POST /api/clients/:id/agents/:agentId/start` - Agent-Container starten (per Proxy)
- `POST /api/clients/:id/agents/:agentId/stop` - Agent-Container stoppen (per Proxy)
- `POST /api/clients/:id/agents/:agentId/restart` - Agent-Container neu starten (per Proxy)
- `GET /api/clients/:id/isolation` - Isolationsstufen des Workspace-Hosts (Empfehlung, bereite Stufen, Revision)
- `POST /api/clients/:id/isolation/probe` - Isolationsstufen des Workspace-Hosts erneut prüfen

Eine ausführliche API-Dokumentation finden Sie in den unten verlinkten Dokumenten zu den Anwendungen und in der API-Referenz.

## Weiterführende Dokumentation

- **[Chat-Oberfläche](./chat-interface.md)** Chatten mit Agenten
- **[Dateiverwaltung](./file-management.md)** Dateioperationen in Containern
- **[Versionsverwaltung](./version-control.md)** Git-Operationen in Containern
- **[WebSocket-Kommunikation](./websocket-communication.md)** Echtzeitkommunikation
- **[Nutzungsstatistiken](./usage-statistics.md)** Nutzungsmetriken auf dem Controller
- **[Nachrichtenfilter](./message-filters.md)** Regex-Filter
- **[Egress-Filterung](./egress-filtering.md)** Filterung des Web-Traffics
- **[Container-Isolationsstufen](./container-isolation.md)** Umgebungen mit Standard-Docker, gVisor-Sandbox, gVisor auf KVM und microVM
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md)** Eigene Provider für Bereitstellung, Kontextimport und Filter
- **[Anwendung Backend Agent Manager](../applications/backend-agent-manager.md)** Details zur Anwendung

---

_Ausführliche Informationen zum Lebenszyklus der Agenten finden Sie in den unten verlinkten Dokumenten zu Anwendungen und Funktionen._
