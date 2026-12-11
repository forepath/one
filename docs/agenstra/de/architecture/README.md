<!-- nav: Architektur -->

# Architekturdokumentation

Dieser Abschnitt beschreibt die Architekturprinzipien, Muster und strukturellen Entscheidungen, auf denen das Agenstra-System aufbaut. Wenn Sie diese Konzepte kennen, können Sie die Plattform wirkungsvoll nutzen und bereitstellen.

## Übersicht

Agenstra folgt einer **verteilten Drei-Schichten-Architektur**, mit der Sie mehrere entfernte Agent-Manager-Instanzen zentral verwalten. Die Architektur basiert auf:

- Prinzipien des **Domain-Driven Design (DDD)** mit klarer Trennung der Zuständigkeiten
- **RESTful-HTTP-APIs** für synchrone Operationen
- **WebSocket (Socket.IO)** für bidirektionale Echtzeitkommunikation
- **Container-basierter Agentenausführung** mit Docker
- **State Management** mit NgRx im Frontend

## Aufbau der Dokumentation

### [Systemübersicht](./system-overview.md)

Architektur im Überblick und Beziehungen zwischen den Komponenten:

- Drei-Schichten-Architektur (Frontend → Controller → Manager)
- Zusammenspiel der Komponenten
- Kommunikationsmuster
- Grafische Architekturdiagramme

### [Komponenten](./components.md)

Detaillierte Aufschlüsselung aller Systemkomponenten:

- Backend-Anwendungen
- Frontend-Anwendungen
- Bibliothekskomponenten
- Abhängigkeiten und Beziehungen

### [Datenfluss](./data-flow.md)

Kommunikationsmuster und Datenfluss:

- Abläufe über die HTTP-REST-API
- Abläufe von WebSocket-Events
- Authentifizierungsabläufe
- State Management (NgRx)

## Zentrale Architekturkonzepte

### Drei-Schichten-Architektur

Agenstra verwendet eine Drei-Schichten-Architektur:

1. **Frontend-Schicht** Angular-Anwendung mit State Management über NgRx
2. **Controller-Schicht** Zentrale Steuerungsebene zur Verwaltung mehrerer Agent-Manager-Instanzen
3. **Manager-Schicht** Verwaltung des Agenten-Lebenszyklus und Ausführung in Containern

### Kommunikationsmuster

- **HTTP-REST-API** Synchrone Operationen (CRUD, Dateioperationen, Git-Operationen)
- **WebSocket (Socket.IO)** Bidirektionale Echtzeitkommunikation (Chat, Events, Logs)
- **Event-Weiterleitung** Der Controller leitet Events zwischen Frontend und Manager weiter

### Authentifizierung und Autorisierung

- **HTTP-Endpoints** Authentifizierung per OIDC, SAML, Users (JWT) oder API-Schlüssel
- **WebSocket** Datenbankgestützte Authentifizierung (Agenten) oder Client-Kontext (Controller)
- **Token-Caching** OAuth2-Token werden aus Effizienzgründen zwischengespeichert

### State Management

- **Frontend** NgRx (Actions, Reducers, Effects, Selectors, Facades)
- **Backend** In-Memory-Zustand für WebSocket-Sitzungen und Token-Caching
- **Datenbank** PostgreSQL für persistente Daten (Clients, Agenten, Zugangsdaten)

## Weiterführende Dokumentation

### Erste Schritte

- **[Erste Schritte](../getting-started.md)** Richten Sie Ihre Umgebung ein

### Funktionen

- **[Client-Verwaltung](../features/client-management.md)** Client-Architektur und -Operationen
- **[Agentenverwaltung](../features/agent-management.md)** Lebenszyklus und Architektur der Agenten
- **[WebSocket-Kommunikation](../features/websocket-communication.md)** Muster der Echtzeitkommunikation

### Bereitstellung

- **[Lokale Entwicklung](../deployment/local-development.md)** Lokaler Aufbau der Architektur
- **[Docker-Bereitstellung](../deployment/docker-deployment.md)** Containerisierte Architektur
- **[Produktions-Checkliste](../deployment/production-checklist.md)** Architekturaspekte für die Produktion

## Architekturprinzipien

### Skalierbarkeit

- **Verteilte Architektur** Ein einzelner Controller kann mehrere Agent-Manager-Instanzen verwalten
- **Horizontale Skalierung** Agent-Manager lassen sich unabhängig voneinander skalieren
- **Zustandsloses Design** Frontend und Controller sind zustandslos (der Zustand liegt in der Datenbank)

### Wartbarkeit

- **Klare Trennung** Jede Schicht hat eigene Zuständigkeiten
- **Modularer Aufbau** Bibliotheken lassen sich unabhängig voneinander verwenden
- **Einheitliche Muster** Dieselben Muster in allen Komponenten

### Sicherheit

- **Authentifizierung** Mehrere Authentifizierungsmethoden (OIDC, SAML, Users, API-Schlüssel)
- **Autorisierung** Rollenbasierte Zugriffskontrolle
- **Sichere Kommunikation** HTTPS und WSS in der Produktion
- **Verwaltung von Zugangsdaten** Sichere Speicherung und Verschlüsselung

Unter **[Sicherheitsdokumentation](../security/README.md)** finden Sie das Register der akzeptierten Risiken, Transparenzhinweise mit Bezug zu CRA und BSI sowie die betrieblichen Kontrollen.

### Zuverlässigkeit

- **Behandlung von Neuverbindungen** Automatische Neuverbindung mit Wiederherstellung des Zustands
- **Fehlerbehandlung** Umfassende Fehlerbehandlung und Wiederherstellung
- **Zustandsüberwachung** Health Checks und Monitoring der Container

---

_Detaillierte Informationen zur Implementierung finden Sie in der [Anwendungsdokumentation](../applications/backend-agent-controller.md) und den oben verlinkten Funktionsdokumenten._
