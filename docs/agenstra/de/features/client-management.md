<!-- nav: Client-Verwaltung -->

# Client-Verwaltung

Mit der Client-Verwaltung verbinden Sie sich von einer einzigen Konsole aus mit mehreren entfernten Agent-Manager-Instanzen und verwalten diese.

## Übersicht

Ein Client steht für eine Verbindung zu einem entfernten Agent-Manager-Dienst. Sie haben zwei Möglichkeiten:

1. **Mit einem vorhandenen Agent-Manager verbinden** Wenn bereits ein Agent-Manager läuft
2. **Einen neuen Server bereitstellen** Einen Cloud-Server automatisch bereitstellen und den Agent-Manager darauf installieren

Bei der Authentifizierung über users, oidc oder saml unterstützt Agenstra **Berechtigungen pro Client** und ermöglicht so mandantenfähige Szenarien. Jeder Client hat einen Ersteller und kann mehreren Benutzern mit unterschiedlichen Rollen zugeordnet sein.

## Client anlegen

### Mit einem vorhandenen Agent-Manager verbinden

1. Öffnen Sie im Frontend den Bereich „Workspaces“.
2. Klicken Sie auf „Workspace anlegen“ (die Schaltfläche **+** über der Workspace-Liste) und lassen Sie „Vorhandener Workspace“ ausgewählt.
3. Geben Sie die Workspace-Daten ein:
   - **Name**: Ein aussagekräftiger Name für diesen Client
   - **Endpunkt**: Der HTTP-API-Endpunkt Ihres Agent-Managers (z. B. `http://localhost:3000`). Socket.IO und VNC verwenden denselben Origin (`/socket/agents`, `/socket/vnc`).
   - **Authentifizierungstyp**: Wählen Sie `api_key`, `oidc` oder `mtls` (Client-Zertifikat; nur für manuell angelegte Clients)
   - **API key** (bei API-Schlüssel-Authentifizierung): Der API-Schlüssel für die Authentifizierung
   - **OIDC-Client-Zugangsdaten** (bei OIDC): Client-ID, Secret, optional Issuer und Scope
4. Klicken Sie auf „Erstellen“.

Das System führt dann folgende Schritte aus:

- Es legt die Client-Entität in der Datenbank an.
- Es prüft die Verbindung zum entfernten Agent-Manager.
- Es ruft die Client-Konfiguration ab und speichert sie (Git-Repository-URL, verfügbare Agent-Typen).
- Es gibt die Client-Details einschließlich des API-Schlüssels zurück (beim Typ API_KEY).

### Neuen Server bereitstellen

Details zur automatischen Server-Bereitstellung finden Sie in der Dokumentation zur [Server-Bereitstellung](./server-provisioning.md).

## Client-Konfiguration

Jeder Client enthält ein Feld `config`, das automatisch vom entfernten Agent-Manager abgerufen wird:

- **`gitRepositoryUrl`** Die Git-Repository-URL, die auf der Agent-Manager-Instanz konfiguriert ist
- **`agentTypes`** Array der verfügbaren Agent-Provider-Typen (z. B. `['opencode']`)

Anhand dieser Konfiguration sehen Sie, welche Agent-Typen auf der jeweiligen Agent-Manager-Instanz verfügbar sind.

Agent-Manager, die Container-Isolationsstufen unterstützen, melden in `config` zusätzlich **`isolation`** (ihren ermittelten Fähigkeitsdatensatz).

## Übersicht der Workspace-Isolation

Jede Client-Antwort enthält mit **`isolation`** eine Zusammenfassung der [Container-Isolationsstufen](./container-isolation.md) des Workspace-Hosts:

- **`recommendedLevel`** Stärkste einsatzbereite Stufe (`microvm`, `sandboxed-kvm`, `sandboxed` oder `standard`), die für neue Umgebungen vorausgewählt wird; `null`, wenn der Host keine Umgebungen ausführen kann
- **`availableLevels`** Einsatzbereite Stufen, die stärkste zuerst
- **`levels`** Zustand (`ready`, `unsupported`, `probe-failed`, `disabled-by-admin`, ...), Runtime und Ursachencode pro Stufe
- **`revision`** Revision der Fähigkeiten, die beim Anlegen einer Umgebung mitgesendet wird (veraltete Auswahlen werden abgelehnt)
- **`levels`** Zustand pro Stufe; enthält immer `standard`, `sandboxed`, `sandboxed-kvm` und `microvm` (Stufen, die ein älterer Manager nicht meldet, erscheinen als `unsupported` mit `E_MANAGER_UNSUPPORTED`)
- **`supported`** `false`, wenn der Agent-Manager älter als die Isolationsstufen ist (nur Standard)
- **`stale`** `true`, wenn der Agent-Manager nicht erreichbar war und der zuletzt gespeicherte Snapshot angezeigt wird

Die Konsole zeigt die Stufen am Workspace an und bietet im Dialog „Workspace bearbeiten“ die Aktion **Isolation erneut prüfen** (`POST /api/clients/:id/isolation/probe`, Verwaltungszugriff auf den Workspace), nachdem ein Host für gVisor (oder KVM) vorbereitet wurde. Die Workspace-Liste zeigt **MicroVM verfügbar**, wenn die Stufe microvm einsatzbereit ist, andernfalls **KVM-Sandbox verfügbar**, wenn die Stufe sandboxed-kvm einsatzbereit ist. Änderungen der Fähigkeiten werden als [Webhook](./webhooks.md)-Events `isolation.*` veröffentlicht.

## Clients verwalten

### Clients anzeigen

- Alle Clients mit Status und Konfiguration auflisten
- Client-Details einschließlich Endpunkt und Authentifizierungstyp ansehen
- Verfügbare Agent-Typen jedes Clients einsehen
- Bei Workspaces mit laufenden Umgebungsvorgängen einen gestapelten Fortschrittsbalken der Bereitstellung sehen (ein Segment pro Umgebung, die gerade angelegt oder aktualisiert wird)
- Nicht erreichbare Workspaces zeigen ein Warnsymbol. Ist ein solcher Workspace ausgewählt, zeigt die Umgebungsliste unterhalb der Suche einen Leerzustand mit dem Verbindungsfehler, und Suche sowie Hinzufügen sind deaktiviert.

### Client aktualisieren

1. Öffnen Sie in der Workspace-Liste das Zeilenmenü des Workspace.
2. Klicken Sie auf „Bearbeiten“ (öffnet den Dialog **Workspace bearbeiten**).
3. Ändern Sie die Workspace-Daten.
4. Klicken Sie auf „Speichern“.

Ändern sich der **Endpunkt**, der **Authentifizierungstyp** oder der **OIDC-Issuer**, müssen Sie die Zugangsdaten des
(neuen) Authentifizierungstyps in derselben Aktualisierung erneut eingeben (API-Schlüssel; OIDC-Client-ID und Secret;
mTLS-Zertifikat und privater Schlüssel). Andernfalls lehnt die API die Aktualisierung mit **400** ab; die Konsole zeigt
einen Hinweis an und lässt **Speichern** deaktiviert, bis die Felder ausgefüllt sind. Gespeicherte Zugangsdaten werden
nie an einen geänderten Endpunkt oder Issuer gesendet.

Administratoren sehen im Dialog **Workspace bearbeiten** eine Warnung, wenn der Agent-Manager des Workspace noch weitere
Workspaces beherbergt: Umgebungen auf einem Agent-Manager können die Dateien aller Umgebungen lesen, die er beherbergt,
deshalb bilden diese Workspaces eine gemeinsame Vertrauensdomäne. Siehe [Vertrauensdomäne](../security/container-images.md#vertrauensdomäne-ein-agent-manager).

Hat jemand anderes den Workspace inzwischen geändert, können Sie als API-Client verhindern, dass Ihre Eingaben diese
Änderung überschreiben: Senden Sie beim Aktualisieren oder Löschen die `version` des Workspace im Header
`X-Entry-Version`. Hat er sich seitdem geändert, erhalten Sie `409` mit dem Code `ENTRY_CHANGED` und den gespeicherten
Workspace in `current`. Ohne den Header gilt die letzte Änderung.

### Client löschen

1. Öffnen Sie in der Workspace-Liste das Zeilenmenü des Workspace.
2. Klicken Sie auf „Löschen“.
3. Bestätigen Sie das Löschen im Dialog **Workspace löschen**.

**Hinweis**: Wenn Sie einen Client löschen, werden auch alle für diesen Client gespeicherten Agent-Zugangsdaten gelöscht.

## Berechtigungen pro Client

Bei der Authentifizierung über **users**, **oidc** oder **saml** steuern Berechtigungen pro Client den Zugriff auf Clients. Im Modus **api-key** spielen Benutzer keine Rolle, und alle Berechtigungsprüfungen entfallen.

### Zugriffsregeln

Ein Benutzer erhält Zugriff auf einen Client, wenn:

- er **globaler Administrator** ist (Rolle `admin` in der Tabelle users),
- er der **Ersteller** des Clients ist (`user_id` stimmt überein) oder
- er in der Beziehungstabelle `client_users` für diesen Client eingetragen ist.

### Client-Rollen

Jede Beziehung zwischen Benutzer und Client hat eine Rolle:

- **`admin`** Darf Benutzer verwalten (hinzufügen/entfernen) und hat vollen Zugriff auf den Client
- **`user`** Darf auf den Client zugreifen, aber keine Benutzer verwalten

### Client-Benutzer verwalten

Benutzer werden einem Client über ihre E-Mail-Adresse hinzugefügt. Das gilt für die Authentifizierung über users, oidc und saml; im Modus api-key spielen Benutzer keine Rolle, und diese Endpunkte sind nicht anwendbar.

**Berechtigungen**:

- Globale Administratoren dürfen Benutzer mit jeder Rolle hinzufügen und jeden entfernen.
- Ersteller eines Clients dürfen Benutzer mit jeder Rolle hinzufügen und jeden entfernen.
- Client-Administratoren dürfen nur Benutzer mit der Rolle `user` hinzufügen und Benutzer entfernen (keine anderen Administratoren).
- Client-Benutzer dürfen niemanden hinzufügen oder entfernen.

## Authentifizierungstypen

### API-Schlüssel-Authentifizierung

- **Typ**: `api_key`
- **Konfiguration**: Der API-Schlüssel wird automatisch erzeugt oder vorgegeben.
- **Verwendung**: Der API-Schlüssel wird für alle HTTP-Requests an den Agent-Manager verwendet.
- **Speicherung**: Der API-Schlüssel wird sicher in der Datenbank gespeichert.

### OIDC-Authentifizierung

- **Typ**: `oidc` (der Agent-Manager läuft mit `AUTHENTICATION_METHOD=oidc`)
- **Konfiguration**: `oidcClientId`, `oidcClientSecret` (nur schreibbar), optional `oidcIssuer` (Standard ist `OIDC_ISSUER` des Controllers) und `oidcScope`
- **Verwendung**: OAuth-2.0-Client-Credentials-Grant gegen den per Discovery ermittelten Token-Endpunkt des Issuers, mit Token-Caching
- **SSRF-Richtlinie**: Ein Issuer pro Client, der von `OIDC_ISSUER` abweicht (samt seinem Token-Endpunkt), muss dieselben Prüfungen bestehen wie Client-Endpunkte (`CLIENT_ENDPOINT_ALLOWED_HOSTS`, keine privaten Adressen).
- **Token-Verwaltung**: Tokens werden automatisch zwischengespeichert und erneuert.

### mTLS-Authentifizierung (Client-Zertifikat)

- **Typ**: `mtls` (der Agent-Manager läuft mit `AUTHENTICATION_METHOD=mtls` und vertraut der CA des Zertifikats über `MTLS_CA_CERT`)
- **Konfiguration**: `mtlsCertificate` (PEM-Kette, Leaf-Zertifikat zuerst) und `mtlsPrivateKey` (unverschlüsseltes PEM, nur schreibbar); in der Konsole wählen Sie beide Dateien aus. Sie werden als Paar validiert und gemeinsam ersetzt.
- **Verwendung**: Jeder HTTP-Request und jeder WebSocket-Handshake zum Manager trägt eine frische Zertifikatszusicherung (`Authorization: Certificate …`, 60 s, `aud` = Origin des Managers).
- **Speicherung**: Der private Schlüssel wird AES-256-GCM-verschlüsselt gespeichert und nie zurückgegeben; Antworten enthalten Fingerabdruck, CN und Ablaufdatum des Zertifikats. Ein Wechsel zu einem anderen Typ löscht das Paar.
- **Nicht verfügbar** für bereitgestellte Server. Siehe [Authentifizierung – Controller → Agent-Manager über mTLS](./authentication.md#controller-agent-manager-über-mtls)

## API-Endpunkte

### Client-Verwaltung

- `GET /api/clients` – Alle Clients auflisten (im Modus users/oidc/saml nach Benutzerzugriff gefiltert)
- `GET /api/clients/:id` – Einen einzelnen Client per UUID abrufen
- `POST /api/clients` – Einen neuen Client anlegen
- `POST /api/clients/:id` – Einen vorhandenen Client aktualisieren
- `DELETE /api/clients/:id` – Einen Client löschen
- `GET /api/clients/:id/isolation` – Zusammenfassung der Container-Isolation des Workspace-Hosts
- `POST /api/clients/:id/isolation/probe` – Container-Isolationsstufen des Workspace-Hosts erneut prüfen

### Client-Benutzerverwaltung (nur Authentifizierung über users/oidc/saml)

- `GET /api/clients/:id/users` – Benutzer auflisten, die einem Client zugeordnet sind
- `POST /api/clients/:id/users` – Einen Benutzer per E-Mail-Adresse einem Client hinzufügen
- `DELETE /api/clients/:id/users/:relationshipId` – Einen Benutzer von einem Client entfernen

Im Modus api-key spielen Benutzer keine Rolle; diese Endpunkte sind dann nicht anwendbar.

Eine ausführliche API-Dokumentation finden Sie in den unten verlinkten Anwendungs- und API-Referenzdokumenten.

## Weiterführende Dokumentation

- **[Server-Bereitstellung](./server-provisioning.md)** Automatische Server-Bereitstellung
- **[Agentenverwaltung](./agent-management.md)** Agents eines Clients verwalten
- **[Container-Isolationsstufen](./container-isolation.md)** Standard-, gVisor-Sandbox-, gVisor-auf-KVM- und MicroVM-Umgebungen
- **[WebSocket-Kommunikation](./websocket-communication.md)** Echtzeitkommunikation mit Clients
- **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)** Details zur Anwendung

---

_Ausführliche API-Spezifikationen finden Sie in den unten verlinkten Anwendungsdokumenten._
