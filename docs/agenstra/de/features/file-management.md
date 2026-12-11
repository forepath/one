<!-- nav: Dateiverwaltung -->

# Dateiverwaltung

Dateisystem-Operationen in Agent-Containern: Dateien und Verzeichnisse lesen, schreiben, anlegen, löschen und verschieben.

## Übersicht

Mit der Dateiverwaltung arbeiten Sie mit dem Dateisystem in Agent-Containern. Alle Operationen laufen direkt im Workspace des Containers, der in der Regel ein geklontes Git-Repository enthält.

Die **Codesuche** im Workspace (Pfad und Textinhalt) wird auf der OpenSearch-Instanz des Agent-Controllers anhand von Änderungsbenachrichtigungen des Managers indiziert. Siehe [Codesuche im Workspace](./workspace-code-search.md). Entfernte `fileUpdateNotification`-Ereignisse (einschließlich `socketId: system`) halten geöffnete Editor-Vorschauen synchron, ohne Dateiinhalte über den WebSocket zu übertragen.

Bei Text-Editoren mit ungespeicherten Änderungen werden Benachrichtigungen mit dem aktuellen Editor-Inhalt, der gespeicherten Version und einem eventuell laufenden Speichervorgang abgeglichen, bevor ein Konflikt durch eine externe Änderung angezeigt wird. So werden Systembenachrichtigungen, die vor der HTTP-Antwort des Speichervorgangs eintreffen, ebenso korrekt behandelt wie doppelte Benachrichtigungen, ohne ein zeitbasiertes Unterdrückungsfenster, das echte entfernte Änderungen verbergen könnte. Der Abschluss des Speicherns richtet sich nach expliziten Erfolgs- bzw. Fehleraktionen; fehlgeschlagene Speichervorgänge und Änderungen während des Speicherns bleiben als ungespeichert markiert. Fehler bei der Prüfung werden protokolliert, und die Konfliktabfrage bleibt bestehen, damit lokale Änderungen nicht unbemerkt überschrieben werden. Die WebSocket-Payloads bleiben unverändert.

## Dateioperationen

### Verzeichnis auflisten

Durchsuchen Sie die Struktur des Dateisystems:

- Durch Verzeichnisse navigieren
- Dateien und Unterverzeichnisse anzeigen
- Datei-Metadaten ansehen (Größe, Typ)

Relative Pfade wie `apps` werden unterhalb der Workspace-Wurzel des Workers aufgelöst (`/app/apps` bei OpenCode). Die Ausgabe von Docker exec wird anhand ihrer acht Byte langen Frame-Header dekodiert, bevor Auflistung oder Metadaten geparst werden, und Auflistungsbefehle verwenden argv direkt, damit das Shell-Quoting erhalten bleibt. Einträge, die zwischen Auflistung und Metadatenabfrage entfernt wurden, werden übersprungen, ohne die übrigen Dateien auszublenden. Fehler bei Verzeichnis- und anderen Metadatenbefehlen werden als Fehler weitergegeben, statt als leeres Verzeichnis gemeldet zu werden.

### Datei lesen

Dateiinhalte als rohe HTTP-Bytes öffnen und anzeigen (nicht als JSON/Base64):

- Der Response-Body enthält die Datei-Bytes; die Einordnung erfolgt über `X-File-Type` (`text` | `image` | `video` | `audio` | `pdf` | `binary`) und einen konkreten `Content-Type`
- Es wird stets `Accept-Ranges: bytes` angegeben; Clients können `Range` für Teil-Lesevorgänge senden (**206** + `Content-Range`)
- **HEAD** liefert dieselben Einordnungs-Header + `Content-Length` ohne Body, damit die UI vor der Übertragung der Bytes über die Darstellung entscheiden kann
- Optional setzt `?download=true` den Header `Content-Disposition: attachment`
- UI: Monaco für Text; Vorschau für Bild, Video, Audio und PDF; binäre (und übergroße) Dateien werden nur zum Download angeboten, ohne vollständigen GET
- Große Dateien sollten über Range-Abrufe geladen werden, wenn sie das Budget einer einzelnen Antwort überschreiten

### Datei schreiben

Dateiinhalte als rohe Bytes bearbeiten und speichern:

- Bevorzugt einen passenden `Content-Type` angeben; `X-File-Type` ist optional
- Agent-Manager und Controller parsen **alle** PUT-Bodys für Dateien als rohe Bytes (Zuordnung über die Route, nicht über eine MIME-Erlaubnisliste), sodass Uploads mit jedem `Content-Type` funktionieren, den der Browser sendet
- Einzelner PUT ohne `Content-Range`: vollständige Datei, feste Obergrenze **10MB**
- Upload in Teilen: aufeinanderfolgende `Content-Range: bytes start-end/total` (+ optional `X-Upload-Id`); zusammengesetzt bis zu **100MB**
- Uploads im Dateibaum verwenden `Blob.slice`-Teile und zeigen den Fortschritt in Prozent in den Zeilen ausstehender Uploads an

### Datei oder Verzeichnis anlegen

Neue Dateien oder Verzeichnisse anlegen:

- Nur leere Dateien oder Verzeichnisse anlegen (`{ type }`); Inhalte schreiben Sie per PUT
- Leere Verzeichnisse anlegen
- Dateiberechtigungen festlegen

### Datei oder Verzeichnis löschen

Dateien oder Verzeichnisse entfernen:

- Einzelne Dateien löschen
- Verzeichnisse löschen (rekursiv)
- Löschen vorher bestätigen

### Datei oder Verzeichnis verschieben

Dateien und Verzeichnisse verschieben oder umbenennen:

- Dateien an andere Orte verschieben
- Dateien und Verzeichnisse umbenennen
- Dateipfade aktualisieren
- Im Dateibaum der Web-IDE: **Ausschneiden (Strg/Cmd+X) + Einfügen (Strg/Cmd+V)** verschiebt eine oder mehrere ausgewählte Dateien bzw. Ordner (in einer Warteschlange). Geöffnete Editor-Tabs werden angepasst, wenn sich Pfade ändern.

### Kopieren / Einfügen (Web-IDE)

Die Zwischenablage des Dateibaums in der Agent-Konsole:

- **Kopieren** dupliziert Dateien und vollständige Ordner-Teilbäume in das Einfügeziel
- **Ausschneiden** verschiebt die Auswahl (einschließlich Ordnern) in das Einfügeziel
- Bei Namenskonflikten beim Kopieren oder Hochladen werden Sie zwischen **Ersetzen** und **Beide behalten** (`name (1).ext`) gefragt; beim Ausschneiden werden bei Konflikten immer beide behalten
- Der Upload über die Kopfzeile zielt, sofern zutreffend, auf den einzelnen ausgewählten Ordner, andernfalls auf die Workspace-Wurzel
- Eingeklappte Einfügeziele werden automatisch ausgeklappt (wie beim Upload)
- Bei Mehrfachauswahl werden nur die obersten Wurzeln berücksichtigt

Hinweise zur Implementierung stehen im Dokument der Feature-Bibliothek `libs/domains/agenstra/frontend/feature-agent-console/docs/file-tree.md`.

## Ablauf einer Dateioperation

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    U->>F: Datei lesen
    F->>AC: GET .../files/:path (arraybuffer, optional Range)
    AC->>AM: GET .../files/:path
    AM->>C: Bytes lesen
    C-->>AM: Datei-Bytes
    AM-->>AC: 200/206 + X-File-Type + roher Body
    AC-->>F: StreamableFile + Header
    F->>F: Vorschau / Monaco / Download

    U->>F: Datei speichern / hochladen
    F->>AC: PUT roher Body (oder Content-Range-Teile)
    AC->>AM: PUT .../files/:path
    AM->>C: Schreiben (bei Teilen zusammensetzen)
    C-->>AM: Erfolg
    AM->>AM: Andere Clients benachrichtigen (fileUpdate)
    AM-->>AC: 204
    AC-->>F: 204
    F->>F: Erfolg anzeigen
```

## Dateiaktualisierungen in Echtzeit

Wird eine Datei geändert, erhalten andere verbundene Clients eine Benachrichtigung per WebSocket:

```typescript
{
  event: 'fileUpdate',
  payload: {
    agentId: 'agent-uuid',
    path: '/path/to/file'
  }
}
```

Das ermöglicht die Zusammenarbeit in Echtzeit und stellt sicher, dass alle Clients den aktuellen Stand der Datei sehen.

## API-Endpoints

### Dateioperationen

- `GET /api/clients/:id/agents/:agentId/files` - Verzeichnisinhalt auflisten
- `GET /api/clients/:id/agents/:agentId/files/:path` - Datei-Bytes lesen (`X-File-Type`, optional `Range` / `download`)
- `POST /api/clients/:id/agents/:agentId/files/:path` - Leere Datei oder leeres Verzeichnis anlegen
- `PUT /api/clients/:id/agents/:agentId/files/:path` - Datei-Bytes schreiben (optional in `Content-Range`-Teilen)
- `DELETE /api/clients/:id/agents/:agentId/files/:path` - Datei oder Verzeichnis löschen
- `PATCH /api/clients/:id/agents/:agentId/files/:path` - Datei oder Verzeichnis verschieben

Eine ausführliche API-Dokumentation finden Sie in den unten verlinkten Anwendungs- und API-Referenzdokumenten.

## Beschränkung auf den Workspace

Die Datei-API arbeitet ausschließlich innerhalb des Agent-Workspaces (`/app` bei OpenCode):

- Relative Pfade (einschließlich `./…`) werden unterhalb der Workspace-Wurzel aufgelöst. Absolute Pfade werden nur akzeptiert, wenn sie bereits in den Workspace zeigen (z. B. `/app/src/main.ts`); jeder andere absolute Pfad (`/etc/passwd`, `/opt/workspace/…`, `/home/agenstra/…`) wird mit **400** abgelehnt.
- `..`-Segmente, Null-Bytes und andere Steuerzeichen werden abgelehnt. Änderungen an der Workspace-Wurzel selbst (Schreiben, Anlegen, Löschen, Verschieben) werden abgelehnt. Der Agent-Controller weist `.`/`..`-Dateipfade zusätzlich vor der Weiterleitung zurück, damit eine URL-Normalisierung sie nicht an andere Endpoints des Agent-Managers leiten kann.
- Vor jeder Operation ermittelt der Agent-Manager das kanonische Ziel im Container (`realpath`). Pfade, deren übergeordnete Verzeichnisse oder endgültiges Ziel Symlinks sind, die aus dem Workspace hinauszeigen, werden mit **400** abgelehnt (`Path resolves outside the agent workspace`). Das Löschen oder Verschieben eines Symlinks betrifft den Link selbst, niemals sein Ziel.
- Alle Dateibefehle, auch Lesevorgänge, die Bytes per `cat` statt `docker cp` streamen, laufen als nicht privilegierter Runtime-Benutzer des Agenten (`agenstra`, UID 10001), also als derselbe Benutzer, dem `/app` gehört und der OpenCode ausführt. Eine Race Condition, die nach der Prüfung ein Verzeichnis gegen einen Symlink austauscht, verschafft daher keine Rechte über die des Agenten hinaus.

Konfiguration, die Agenstra außerhalb des Workspaces einbringt, also OpenCode-Ebenendateien (z. B. unter `~/.config/opencode`) und Kontextanhänge unter `/opt/agenstra/context`, schreibt der Agent-Controller über die separate, controller-interne `system-files`-API des Managers. Diese Pfade gehören root, sind für den Runtime-Benutzer schreibgeschützt und über die benutzerseitige Datei-API nicht erreichbar. Siehe [Agent-Konfiguration](./agent-configuration.md) und die Anwendungsdokumentation des Agent-Managers.

## Weiterführende Dokumentation

- **[Web-IDE](./web-ide.md)** Integration des Monaco Editors
- **[Versionsverwaltung](./version-control.md)** Git-Operationen
- **[Agentenverwaltung](./agent-management.md)** Agent-Container

---

_Details zu den Dateioperationen finden Sie in den unten verlinkten Anwendungsdokumenten._
