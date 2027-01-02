<!-- nav: Funktionen -->

# Dokumentation der Funktionen

Dieser Abschnitt dokumentiert ausführlich alle Funktionen des Agenstra-Systems.

## Übersicht

Agenstra bietet einen vollständigen Funktionsumfang, um eine verteilte Infrastruktur aus KI-Agenten zu verwalten:

- **[Agent-Konfiguration](./agent-configuration.md)** Oberfläche für Runtime-Einstellungen auf drei Ebenen (strukturiert + roh), Overlays nur für V2, Vererbungssperren
- **Client-Verwaltung** Mehrere entfernte Agent-Manager-Instanzen verwalten
- **Agentenverwaltung** KI-Agenten anlegen, verwalten und mit ihnen arbeiten
- **Server-Bereitstellung** Automatisierte Bereitstellung von Cloud-Servern
- **WebSocket-Kommunikation** Bidirektionale Kommunikation in Echtzeit
- **Dateiverwaltung** Dateisystemoperationen in Agent-Containern
- **Versionsverwaltung** Git-Operationen direkt aus der Weboberfläche
- **Web-IDE** Integration des Monaco Editors zur Codebearbeitung
- **Chat-Oberfläche** KI-Chat mit Antworten in Echtzeit
- **[Dateianhänge](./file-attachments.md)** Dateien an Tickets, Wissensseiten und den Chat-Kontext anhängen bzw. herunterladen, mit schreibgeschützter Spiegelung für Agenten
- **[Plan Mode im Chat](./chat-plan-mode.md)** Planung mit OpenCode, die nur erkundet, mit Verfeinern und Ausführen im Chat; auf der durchsuchbaren Seite **Pläne** bearbeiten Sie Pläne, bis sie ausgeführt werden
- **[Agentenaufgaben](./agent-tasks.md)** Wiederkehrende, per Cron geplante Agenten-Prompts, verwaltet in der Konsole oder vom Agenten selbst
- **[Umgebungsgraphen](./environment-graphs.md)** Referenzgraphen für Code bzw. Wissen, Pfade und Prompts pro Umgebung, Erkundung von Workspace- und globalem Graphen sowie die MCP-Tools `agenstra_graph_*`
- **[Agentenübergaben](./agent-handoffs.md)** Agenten übergeben Aufgaben an andere Agenten desselben Workspaces und erhalten immer eine Antwort zurück
- **[Deployments](./deployment.md)** Deployment-Workflows pro Workspace über von Admins verwaltete CI/CD-Verbindungen (GitHub Actions, GitLab CI, Jenkins), Laufhistorie, Live-Status und die MCP-Tools `agenstra_deployments_*`
- **Authentifizierung** Mehrere Authentifizierungsmethoden mit konfigurierbarer Benutzerregistrierung
- **Tickets und Workspaces** Ticket-Boards, Migration und Automatisierung auf dem Controller
- **Nutzungsstatistiken** Nutzungs- und Filtermetriken aus dem Controller (unabhängig von den Container-Statistiken)
- **[Admin-Übersicht](./admin-overview.md)** Dashboard der Instanz für Admins und Manager: Aktivität, Tickets, Läufe und Sicherheit, gesamt oder pro Workspace
- **[Aufgabenzentrale](./action-center.md)** Live-Aufgabenliste in einer Seitenleiste für Admins und Manager: Freigaben, fehlgeschlagene Automatisierungen und Deployments, defekte Integrationen und Einrichtungsvorschläge, mit Stummschalten
- **[Benachrichtigungen](./notifications.md)** Toasts für jedes Ergebnis und Live-Ereignis, eine Benachrichtigungszentrale hinter der Glocke (Ereignisse des Servers 30 Tage pro Benutzer gespeichert) und optionale Desktop-Benachrichtigungen
- **Nachrichtenfilter** Mehrstufige Regex-Richtlinien für den Chat-Verkehr
- **Egress-Filterung** Filterung des Web-Traffics pro Umgebung über einen Egress-Guard-Sidecar
- **Container-Isolationsstufen** Wahl pro Umgebung zwischen Standard-Docker (`runc`), einer gVisor-Sandbox, gVisor auf KVM und einer KVM-microVM, abgesichert durch Runtime-Prüfungen
- **Atlassian-Import** Von Admins verwaltete Site-Verbindungen und Importkonfigurationen (Jira und Confluence) für Tickets und Wissen
- **Dynamische Provider-Plugins** Bereitstellung, Agenten, Kontextimport und Chat-Filter über per Umgebungsvariable konfigurierte Pakete erweitern
- **OpenTelemetry** Optionale Prometheus-Metriken und OTLP-Export (standardmäßig deaktiviert)

## Funktionen

### [Agent-Konfiguration](./agent-configuration.md)

Runtime-Einstellungen auf drei Ebenen (Admin / Workspace / Umgebung) mit einem gemeinsamen strukturierten Editor, einem JSON-Rohmodus, Vererbungssperren für Pfade und Overlays nur für V2, die mit den Agenten-Workern synchronisiert werden.

**Wichtige Funktionen**:

- Strukturierte Tabs nach Abschnitten sowie jederzeit verfügbares Roh-JSON
- Stapelbare MCP-Server, Skills und Plugins; Ersetzen und Sperren für Berechtigungen und Richtlinien
- Netzwerkeinstellungen werden als Secrets der jeweiligen Ebene gespeichert (`HTTP_PROXY`, …)
- Konsolenroute `/agent-config` sowie Dialoge für Workspace und Umgebung im Chat

### [Client-Verwaltung](./client-management.md)

Legen Sie Clients (entfernte Agent-Manager-Instanzen) an und verwalten Sie sie. Verbinden Sie sich mit bestehenden Agent Managern oder stellen Sie neue Server automatisch bereit.

**Wichtige Funktionen**:

- Clients anlegen, lesen, aktualisieren und löschen
- Authentifizierung konfigurieren (API-Schlüssel oder OIDC-Client-Credentials)
- Berechtigungen pro Client (Modus users / oidc / saml): Benutzer mit Rollen hinzufügen und entfernen
- Client-Konfiguration und verfügbare Agententypen anzeigen
- Mehrere Agent-Manager-Instanzen aus einer Konsole verwalten

### [Agentenverwaltung](./agent-management.md)

Legen Sie KI-Agenten an und verwalten Sie ihren gesamten Lebenszyklus. Agenten laufen in Docker-Containern; Sie arbeiten mit ihnen über den Chat und über Dateioperationen.

**Wichtige Funktionen**:

- Agenten anlegen, lesen, aktualisieren und löschen
- Authentifizierung der Agenten und Verwaltung der Zugangsdaten
- Verwaltung des Container-Lebenszyklus
- Plugin-basiertes System für Agent-Provider

### [Server-Bereitstellung](./server-provisioning.md)

Automatisierte Bereitstellung von Cloud-Servern mit Docker und Agent Manager. Unterstützt Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure und dataforest.

**Wichtige Funktionen**:

- Server bei jedem Provider mit hinterlegten Zugangsdaten bereitstellen
- Docker automatisch installieren
- Agent Manager automatisch bereitstellen
- Authentifizierung, Git-Repositories und Agenteneinstellungen konfigurieren

### [WebSocket-Kommunikation](./websocket-communication.md)

Bidirektionale Echtzeitkommunikation zwischen Frontend, Controller und Manager. Überträgt Chat-Nachrichten und Ereignisse und synchronisiert den Zustand.

**Wichtige Funktionen**:

- Echtzeit-Chat mit KI-Agenten
- Weiterleitung von Ereignissen zwischen den Komponenten
- Automatische Wiederverbindung mit Wiederherstellung des Zustands
- Wiederherstellung des Chat-Verlaufs

### [Dateiverwaltung](./file-management.md)

Dateisystemoperationen in Agent-Containern: Dateien und Verzeichnisse lesen, schreiben, anlegen, löschen und verschieben.

**Wichtige Funktionen**:

- Dateisystem durchsuchen
- Dateien lesen und bearbeiten
- Dateien und Verzeichnisse anlegen
- Dateien löschen und verschieben
- Dateiänderungen in Echtzeit

### [Versionsverwaltung](./version-control.md)

Alle Git-Operationen direkt aus der Weboberfläche: Status anzeigen, Branches verwalten, committen, pushen, pullen und Konflikte lösen.

**Wichtige Funktionen**:

- Git-Status und Branches anzeigen
- Dateien zum Commit vormerken und wieder entfernen
- Änderungen committen
- Zum Remote pushen und vom Remote pullen
- Rebase ausführen und Branches wechseln
- Merge-Konflikte lösen

### [Web-IDE](./web-ide.md)

Integration des Monaco Editors zur Codebearbeitung in Agent-Containern: Syntaxhervorhebung, Codevervollständigung und Dateiverwaltung.

**Wichtige Funktionen**:

- Syntaxhervorhebung für zahlreiche Sprachen
- Codevervollständigung und IntelliSense
- Dateisystem-Browser
- Dateien speichern und neu laden
- Dateiänderungen in Echtzeit

### [Chat-Oberfläche](./chat-interface.md)

KI-Chat mit Antworten in Echtzeit. Senden Sie Nachrichten an Agenten und erhalten Sie sofort Antworten.

**Wichtige Funktionen**:

- Nachrichten an Agenten senden
- Antworten in Echtzeit empfangen
- Chat-Verlauf anzeigen
- Markdown-Darstellung
- Automatische Wiederherstellung des Verlaufs

### [Plan Mode im Chat](./chat-plan-mode.md)

Planung mit OpenCode direkt aus dem Eingabebereich, die nur erkundet: live aktualisierte Karten im Chat, Verfeinern in einem Dialog, Ausführen im selben sichtbaren Chat.

**Wichtige Funktionen**:

- Plan-Schaltfläche neben der Prompt-Verbesserung
- Vollständiger Snapshot des Kontexts aus dem Eingabebereich wird übergeben
- Versteckte Sitzungen `-plan-*`, die nur erkunden
- Wiederherstellung im Chat auch nach einem vollständigen Neuladen der Seite
- Plan im aktuellen Chat ausführen
- Seite „Pläne“: suchen, bearbeiten bis zur Ausführung (danach schreibgeschützt), verfeinern und Aktivitätsprotokoll

### [Deployments](./deployment.md)

Workspace-Deployments auf dem Agent Controller. Instanz-Admins verwalten die CI/CD-Verbindungen (**Verbindungen → CI/CD**); Workspace-Admins definieren darauf aufbauend Deployment-Workflows und stellen jeden davon allen Umgebungen des Workspaces oder ausgewählten Umgebungen zur Verfügung. Läufe starten Sie aus der Konsole, über die API oder, sofern erlaubt, aus einer Umgebung über den MCP-Server `agenstra`.

**Wichtige Funktionen**:

- Verbindungen zu GitHub Actions (GitHub App oder PAT), GitLab CI (Access Token) und Jenkins (Benutzer + API-Token), freigegeben für alle oder ausgewählte Workspaces
- Workflows mit Repository, Provider-Workflow, Standard-Ref und Eingaben; `global` oder Umgebungen zugewiesen
- Optionale Berechtigung für Agenten, Läufe auszulösen (`agentTriggerEnabled`), für `agenstra_deployments_trigger` / `_cancel_run`
- Laufhistorie einschließlich der beim Provider gestarteten Läufe (`external`), Live-Status, Jobs und Log-Ausschnitte
- Audit-Ereignisse zu Entitäten, Suchindizes und die Webhooks `deployment_workflow.*` / `deployment_run.*`

### [Authentifizierung](./authentication.md)

Mehrere Authentifizierungsmethoden mit konfigurierbarer Benutzerregistrierung. Unterstützt API-Schlüssel, OIDC, SAML 2.0 und die integrierte Benutzerauthentifizierung, deren Registrierung sich optional abschalten lässt.

**Wichtige Funktionen**:

- Authentifizierung per API-Schlüssel für einfache Bereitstellungen
- OIDC (beliebiger Provider, z. B. Keycloak) oder SAML 2.0 für Enterprise-SSO
- Integrierte Benutzerregistrierung mit E-Mail-Bestätigung
- Zurücksetzen des Passworts mit 6-stelligen alphanumerischen Codes
- Benutzerverwaltung durch Admins
- Registrierung optional abschaltbar für ein kontrolliertes Onboarding

### [OpenAI-kompatible API](./openai-compatible-api.md)

Rufen Sie Agenten über den OpenAI-API-Standard auf (Chat Completions, Responses, Conversations, Models, Function Calling), mit PATs, App-Token oder den Zugangsdaten der Instanz.

**Wichtige Funktionen**:

- Eine Basis-URL pro Agent; `model` wählt das LLM des Agenten, Chat-Sitzungen über Header, `conversation` oder `previous_response_id`
- Streaming (SSE), das ausgehende Nachrichtenfilter berücksichtigt
- Function Calling: Der Agent kann neben seinen Workspace-Tools auch die eigenen Tools des Clients (Harnesses) aufrufen
- Dieselben Scopes, Workspace-Zugriffe, Statistiken und Webhooks wie bei Chat-Runden in der Konsole

### [MCP-Server](./mcp-server.md)

Verbinden Sie KI-Clients über das Model Context Protocol, begrenzt durch die Scopes eines persönlichen Zugriffstokens.

**Wichtige Funktionen**:

- Alle Operationen der API über wenige Tools, dazu Live-Ereignisse
- Eigener Token-Scope `mcp:write`, der nie automatisch vergeben wird
- Verwaltungsseite mit Ausschalter, Zugriffsregeln und Aktivitätsliste

### [Agent-Harness-Bibliotheken](./agent-harness.md)

Gemeinsame Node-, NestJS- und Angular-Bibliotheken auf Basis der OpenAI-kompatiblen API, mit denen Sie Agenten in andere Produkte einbetten.

**Wichtige Funktionen**:

- Produkt-Tools registrieren (Decorators in NestJS) mit Schemaprüfung, Aktivierung pro Benutzer und menschlicher Freigabe
- Kontext-Provider pro Runde, Konversationen (Chat-Sitzungen) und die Tool-Schleife des Clients
- Runden vom Produkt-Backend an dessen Frontend weiterleiten (SSE), mit Chat-Zustand in NgRx

### [Pakete](./packages.md)

Prüfen Sie zusätzliche Pakete, bevor sie innerhalb der Anwendung laufen, und bestätigen Sie solche ohne vertrauenswürdige Signatur.

### [Pakete entwickeln](./building-packages.md)

Wie Entwickler ein Paket schreiben: eine Beschreibung, die Regeln und wie das Paket erstellt wird.

### [Warteschlangen](./queues.md)

Zustand von Hintergrundjobs, Zeitplänen und Diensten (Administratoren)

### [Webhooks](./webhooks.md)

Ausgehende Webhook-Endpunkte auf Instanzebene für Controller-Ereignisse, optional gefiltert nach Workspaces.

### [E-Mail-Benachrichtigungen](./email-notifications.md)

Identitäts-E-Mails (Bestätigung, Zurücksetzen des Passworts) über eine BullMQ-Queue.

### [Tickets und Workspaces](./tickets-and-workspaces.md)

Tickets pro Workspace mit Zusammenarbeit, Migration zwischen Clients und Ticket-Automatisierung mit Board-Aktualisierungen in Echtzeit.

**Wichtige Funktionen**:

- Tickets anlegen, lesen, bearbeiten und löschen, Kommentare und Aktivitäten
- Workspace-Migration mit konsistenten Echtzeit-Räumen
- Automatisierung konfigurieren, freigeben, ausführen und abbrechen
- Optionale unterstützte Abläufe zur Erstellung der Beschreibung (siehe OpenAPI)

### [Nutzungsstatistiken](./usage-statistics.md)

Aggregierte Nutzungs- und Filtermetriken auf dem Agent Controller für Reporting und Betrieb.

**Wichtige Funktionen**:

- Zusammenfassungen pro Workspace und global
- Chat-Ein- und -Ausgaben, durch Filter verworfene und markierte Nachrichten sowie Entitätsereignisse
- Ergänzt die Live-Statistiken der **Container** aus dem Agent Manager

### [Admin-Übersicht](./admin-overview.md)

Dashboard mit den wichtigsten Kennzahlen der Instanz für Admins und Manager, aufgebaut wie die Audit-Seite.

**Wichtige Funktionen**:

- Übersichtsleiste, Diagramme zu Nachrichten und Sicherheit sowie Kennzahlen pro Bereich für einen wählbaren Zeitraum
- Gesamtzahlen über alle Workspaces mit Vergleich pro Workspace oder Ansicht eines einzelnen Workspaces
- Dieselben Chat- und Sicherheitssummen wie auf der Audit-Seite; PAT-Scope `statistics:admin`

### [Aufgabenzentrale](./action-center.md)

Live-Aufgabenliste über alle Workspaces in einer Seitenleiste rechts, geöffnet über die Glühbirne in der oberen Leiste (Admins und Manager, in beiden Konsolenmodi).

**Wichtige Funktionen**:

- Vorgeschlagene Einrichtungsschritte oben, Aufgaben pro Bereich als Kartenstapel mit Direktlinks in den passenden Workspace
- Live über Socket.IO (HTTP-Änderungen, Worker-Ereignisse, Valkey-Revisionen); Stummschalten für sich selbst oder (Admins) für alle
- PAT-Scope `action_center:admin` (PATs sehen nur die Workspaces ihres Benutzers)

### [Benachrichtigungen](./notifications.md)

Toasts für Ergebnisse und Live-Ereignisse, aufbewahrt in einer Benachrichtigungszentrale hinter der Glocke in der oberen Leiste (alle angemeldeten Personen; Ereignisse des Servers werden 30 Tage pro Benutzer gespeichert, eigene Rückmeldungen bleiben im aktuellen Tab).

**Wichtige Funktionen**:

- Live-Ereignisse aus Workspaces und Plattform über Socket.IO `socket/notifications`, Empfänger werden auf dem Server bestimmt
- Optionale Desktop-Benachrichtigungen für Warnungen und Fehler, solange der Tab im Hintergrund ist
- Lesestatus live über Tabs und Geräte abgeglichen; Verlaufs-API `/in-app-notifications` (PAT-Scopes `notifications:read` / `notifications:write`)
- Provider-Plugins können Hinweise senden (`provider.notice`), ohne Empfänger zu wählen

### [Nachrichtenfilter](./message-filters.md)

Regex-basierte Nachrichtenfilter (`message_filters`) auf den Ebenen global, Workspace und Umgebung; die restriktivste Regel gilt.

### [Egress-Filterung](./egress-filtering.md)

Filterung des Web-Traffics pro Umgebung über einen Egress-Guard-Sidecar (Squid, dnsmasq, iptables) mit Audit-Ereignissen.

**Wichtige Funktionen**:

- Organisationsweite Richtlinien, synchronisiert vom Controller
- Agentenspezifische Feinabstimmung auf jedem Manager
- Anbindung der Metriken an die Nutzungsstatistiken

### [Container-Isolationsstufen](./container-isolation.md)

Container-Isolation pro Umgebung: **standard** (Docker `runc`), **sandboxed** (gVisor `runsc`, Plattform `systrap`), **sandboxed-kvm** (gVisor `runsc`, Plattform `kvm`; benötigt `/dev/kvm`) oder **microvm** (KVM-microVM mit eigenem Gast-Kernel; benötigt `/dev/kvm`). Stufen stehen erst zur Verfügung, wenn echte Runtime-Prüfungen auf dem Agent-Manager-Host erfolgreich waren, und werden nie stillschweigend herabgestuft.

**Wichtige Funktionen**:

- Automatische Auswahl der stärksten einsatzbereiten Stufe, mit bestätigten Überschreibungen durch Benutzer
- Runtime-Prüfungen (Worker-Image, Dateisystem, Exec, Logs, gemeinsamer Egress-Namespace) mit stabilen Ursachencodes
- Schutz vor veralteten Auswahlen durch Revisionen der Fähigkeiten
- Benachrichtigungen bei Änderungen der Fähigkeiten und bei Überschreibungen
- Vorbereitung des Hosts für gVisor (einschließlich KVM-Erkennung) per cloud-init und eigenständigem Host-Skript

### [Atlassian-Verbindungen](./atlassian-import.md)

**Atlassian-Cloud**-Integrationen nur für Admins (**Verbindungen → Atlassian**): Speichern Sie verschlüsselte Site-Zugangsdaten (OAuth-2.0-Client-Credentials eines Atlassian-Dienstkontos oder E-Mail + API-Token), legen Sie Importbereiche für Jira oder Confluence pro Workspace fest, führen Sie Importe per Scheduler oder bei Bedarf aus und verwalten Sie Synchronisationsmarker für idempotente Importe.

**Wichtige Funktionen**:

- Atlassian-Verbindungen anlegen, lesen, bearbeiten und löschen, mit zwei Authentifizierungsvarianten (`app`: OAuth über ein Dienstkonto, `token`: API-Token) und einem Verbindungstest, dessen Ergebnis als Verbindungsstatus gespeichert wird
- Importkonfigurationen anlegen, lesen, bearbeiten und löschen, mit Parametern für Jira oder Confluence und optionalem übergeordnetem Ticket oder Ordner
- Geplante und manuelle Importläufe mit konfigurierbarer Batch-Größe und Budgets
- Bereinigung der Marker und optionale Freigabe der Marker beim Löschen von Tickets oder Wissen
- Optionale zusätzliche Import-Provider über `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` (siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md))

### [Dynamische Provider-Plugins](./dynamic-provider-plugins.md)

Erweitern Sie die Agenstra-Backends um zusätzliche Provider-Pakete, **ohne** die Images von Controller oder Manager zu forken. Unterstützt fest eingebaute Abhängigkeiten im Deploy-Graphen sowie nach dem Build eingebundene Volumes mit optionalem `npm install` beim Start.

**Wichtige Funktionen**:

- Provider für die Cloud-Bereitstellung auf dem Controller hinzufügen (`DYNAMIC_PROVISIONING_PROVIDERS`)
- Agent-Backends und Chat-Filter auf dem Manager hinzufügen
- `./provider-plugins` einbinden oder beim Containerstart aus einer Registry bzw. aus Tarballs installieren
- Gestuftes Fail-fast für die kritische Registry der Bereitstellungs-Provider (`DYNAMIC_PROVIDERS_FAIL_FAST`)

### [OpenTelemetry](./opentelemetry.md)

Optionales Prometheus-Scraping von Metriken und OTLP-Export für Agent Controller und Agent Manager. Standardmäßig deaktiviert; erfordert `OTEL_ENABLED=true` und Zugangsdaten für Basic Auth.

**Wichtige Funktionen**:

- Hauptschalter über `OTEL_ENABLED`
- Prometheus-Endpunkt unter `/otel/metrics` (außerhalb von `/api`)
- HTTP Basic Auth für Scraper
- Gauges für BullMQ-Queue-Jobs auf dem Controller
- Host- und Runtime-Metriken auf beiden Backends

## Zusammenhänge der Funktionen

```mermaid
graph TB
    CM[Client-Verwaltung]
    AM[Agentenverwaltung]
    SP[Server-Bereitstellung]
    WS[WebSocket-Kommunikation]
    FM[Dateiverwaltung]
    VC[Versionsverwaltung]
    IDE[Web-IDE]
    Chat[Chat-Oberfläche]
    DEP[Deployments]
    AUTH[Authentifizierung]
    TK[Tickets und Workspaces]
    ST[Nutzungsstatistiken]
    FR[Nachrichtenfilter]
    EG[Egress-Filterung]
    CI[Container-Isolation]
    DP[Dynamische Provider-Plugins]

    SP --> CM
    CM --> AM
    AM --> WS
    AM --> FM
    AM --> VC
    AM --> IDE
    AM --> Chat
    CM --> DEP
    DEP --> AM
    WS --> Chat
    WS --> TK
    FM --> IDE
    VC --> IDE
    AUTH --> AM
    AUTH --> ST
    TK --> WS
    FR --> Chat
    FR --> ST
    TK --> AM
    DP --> SP
    DP --> AM
    SP --> CI
    CI --> AM
    EG --> CI
```

## Weiterführende Dokumentation

- **[Erste Schritte](../getting-started.md)** Schnellstart
- **[Architektur](../architecture/README.md)** Systemarchitektur
- **[Anwendungen](../applications/README.md)** Dokumentation der Anwendungen
- **[Bereitstellung](../deployment/README.md)** Anleitungen zur Bereitstellung

---

_Ausführliche Informationen zu jeder Funktion finden Sie auf den jeweiligen Seiten der Funktionsdokumentation._
