<!-- nav: Codesuche im Workspace -->

# Codesuche im Workspace

Suche wie in einer IDE über einen Agent-Workspace hinweg: Pfade und Textinhalte, mit Pfadfiltern zum Ein- und Ausschließen.

## Architektur

| Ebene                | Aufgabe                                                                                                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Agent-Manager**    | Überwacht den Workspace (`inotifywait` per docker exec) und sendet **ausschließlich Benachrichtigungen** (`workspaceIndexChanged`, `workspaceIndexRebuildRequired`, System-`fileUpdateNotification`). Kein OpenSearch. |
| **Agent-Controller** | Verwaltet den OpenSearch-Index `agenstra-workspace-files`. Lädt Dateitexte über den vorhandenen Datei-Proxy nach. Stellt HTTP-APIs für Suche, Status und Neuindizierung bereit.                                        |
| **Frontend**         | Tabs **Dateien** / **Suche** in der Seitenleiste; kommuniziert ausschließlich mit dem Controller.                                                                                                                      |

```mermaid
flowchart LR
  Manager[AgentManager_watcher] -->|WS-Pfadbenachrichtigungen| Controller
  Controller -->|"GET Dateiinhalte"| Manager
  Controller --> OpenSearch[(workspace-files)]
  Console[AgentConsole] --> Controller
```

## Isolation mehrerer Workspaces

Ein physischer OpenSearch-Index enthält viele logische Datenbestände, die über `clientId` + `agentId` unterschieden werden. Jeder Such-, Status- und Neuindizierungspfad nutzt Route Guards für Client und Agent und anschließend verpflichtende OpenSearch-Term-Filter (im Zweifel wird der Zugriff verweigert). Beim Löschen eines Agenten wird dessen Datenbestand entfernt.

## Lebenszyklus des Index

1. Nach der Einrichtung des Workspace startet der Manager den Watcher und sendet `workspaceIndexRebuildRequired`.
2. Der Controller löscht die Dokumente dieses Agenten, durchläuft bzw. listet die Dateien (oder nutzt optionale Pfadvorgaben) und indiziert Pfade und Textinhalte (Regeln 2A: Inhalte von Binärdateien überspringen, `.git` / `node_modules` / Secrets ignorieren, Textobergrenze ca. 10 MB).
3. Inkrementelle Aktualisierungen erfolgen durch API-Schreibvorgänge, VCS-Massenoperationen und inotify.
4. Status pro Agent: `missing` | `indexing` | `ready` | `error`. Die Leerzustände des Suchbereichs spiegeln diese Werte wider.
5. **Neustart des Controllers:** Der Status im Arbeitsspeicher ist leer, die OpenSearch-Dokumente bleiben aber erhalten (sofern das OpenSearch-Volume persistent ist). Der erste Status- oder Suchaufruf für einen Agenten **stellt den Zustand wieder her**, indem er die vorhandenen Dokumente für diese `clientId`+`agentId` zählt. Bei `docCount > 0` wird der Datenbestand als `ready` markiert, ohne vollständigen Neuaufbau. Leere Datenbestände bleiben `missing`, bis neu indiziert wird oder sich der erste Pfad ändert.

## Frontend

- Tabs: Dateien (`Ctrl/Cmd+Shift+E`) und Suche, wenn die Seitenleiste sichtbar ist.
- Suchmodi (ein Tab „Suche“ mit Umschalter):
  - **Volltext** (`Ctrl/Cmd+F`): Pfad, Dateiname und Textinhalt (Teilzeichenfolgen bzw. Teiltreffer).
  - **Dateien** (`Ctrl/Cmd+Shift+F`): nur Pfad und Dateiname (gleiche Teilzeichenfolgensuche, keine Inhaltstreffer oder Ausschnitte).
- Leerzustände: Noch kein Index / Wird indiziert... / Keine Ergebnisse / Index nicht verfügbar.
- Ergebnisse: Jede Datei ist eine Zeile. Enthält ein Treffer Textausschnitte, klappt ein Akkordeon auf und listet jede passende Zeile als auswählbaren Eintrag (auch bei nur einem Texttreffer). Reine Pfadtreffer (ohne Ausschnitt) bleiben eine einfache Dateizeile.
- Die Schaltfläche **Index neu aufbauen** startet die Neuindizierung im Controller und sendet das Neuaufbau-Signal an den Manager.
- Die System-Benachrichtigung `fileUpdateNotification` aktualisiert geöffnete Vorschauen (bei ungespeicherten Änderungen erscheint ein Dialog zum Übernehmen oder Verwerfen).

## API (Controller)

- `GET /clients/{id}/agents/{agentId}/workspace-search?q=&mode=full|files&include=&exclude=`
- `GET /clients/{id}/agents/{agentId}/workspace-search/status`
- `POST /clients/{id}/agents/{agentId}/workspace-search/reindex`

Manager (optional): `POST /agents/{agentId}/workspace-index/rebuild-signal`

## Verzeichnisindex für den Dateibaum

Der Dateibaum des Editors ist unabhängig von der Codesuche. Früher löste jedes Aufklappen eines Ordners
eine Live-Anfrage vom Controller an den Manager und eine Docker-Verzeichnisauflistung aus,
selbst wenn der Browser die Unterelemente dieses Ordners bereits im Cache hatte.

Der Manager pflegt jetzt einen bedarfsgesteuerten relationalen Verzeichnisindex in Postgres
(`agent_directory_index`). Ein Snapshot enthält alle unmittelbaren Unterelemente eines Verzeichnisses,
einschließlich leerer Verzeichnisse, Namen, Datei- bzw. Verzeichnistypen, Größen und Änderungszeitpunkte.
Er enthält keine Dateiinhalte und übernimmt keine Ausschlüsse der Suche. Einträge
sind nach Agent, Container und angefordertem Dateisystempfad getrennt; beim Löschen eines Agenten
werden auch seine Snapshots gelöscht. Führen Sie vor der Bereitstellung die Datenbankmigrationen des Agent-Managers aus.

- Wird ein noch nicht indiziertes Verzeichnis geöffnet, wird es live aufgelistet und das Ergebnis gespeichert. Nachfolgende
  Anfragen verwenden den Snapshot bis zu **30 Sekunden** lang weiter.
- API-Änderungen, Pfadbenachrichtigungen des Watchers sowie Neuaufbau-Benachrichtigungen nach Massen- oder VCS-Operationen
  machen die Snapshots dieses Agenten ungültig, **bevor Suchausschlüsse angewendet werden**.
  Laufende Auflistungen und Invalidierungen werden pro Agent nacheinander ausgeführt, damit ein veralteter Ladevorgang
  eine Invalidierung nicht rückgängig machen kann.
- Der Watcher schließt `.git` und `node_modules` aus und ist unter Umständen nicht verfügbar. Die
  Frischegrenze von 30 Sekunden erzwingt beim nächsten Zugriff einen Live-Abgleich, auch
  ohne Benachrichtigungen. Ein Timer im Manager entfernt abgelaufene Snapshots; er durchsucht nicht
  rekursiv jeden Workspace. Die Neuindizierungs-Jobs der Entitätssuche im Controller
  umfassen keine Dateisystemauflistungen der Container.
- Eine explizite Aktualisierung des Stammverzeichnisses oder eines Ordners übergibt `refresh=true` durch beide HTTP-Schichten
  und umgeht den Snapshot sofort.
- Der Browser speichert die Unterelemente für die Anzeige weiterhin im Cache. Ein kleiner `fpc-spinner` in der
  Ordnerzeile zeigt den Status der Verzeichnisanfrage an und verschwindet bei Erfolg oder Fehler,
  auch bei Aktualisierungen im Hintergrund mit bereits vorhandenen Unterelementen. Fehler beim Auflisten laufen weiterhin
  über die bestehende Fehlerbehandlung für Dateioperationen.

Es handelt sich um einen per Event invalidierten Verzeichnisindex mit begrenzter Veraltung, nicht um eine Garantie,
dass alle externen Dateisystemänderungen sofort erkannt werden. OpenSearch ist weiterhin
nur für die Pfad- und Inhaltssuche zuständig.
