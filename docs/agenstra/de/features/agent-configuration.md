<!-- nav: Agent-Konfiguration -->

# Agent-Konfiguration

Runtime-Konfiguration auf drei Ebenen für Agenstra-Agenten (zugrunde liegen Konfigurationsdokumente von OpenCode V2).

## Ebenen

Vorrang bei **Ersetzen**-Semantik (die spätere Ebene gewinnt): Umgebung (Agent) → Workspace (Client) → Admin (global).

| Ebene          | Oberfläche                                         | API                                                    |
| -------------- | -------------------------------------------------- | ------------------------------------------------------ |
| Admin (global) | Konsole **Agent-Konfiguration** (`/agent-config`)  | `GET/PUT /admin/opencode/config`                       |
| Workspace      | Chat-Dialog **Agent-Konfiguration des Workspaces** | `GET/PUT /clients/:id/opencode/config`                 |
| Umgebung       | Chat-Dialog **Agent-Konfiguration der Umgebung**   | `GET/PUT /clients/:id/agents/:agentId/opencode/config` |

Die Texte im Frontend verwenden nie den Herstellernamen „OpenCode“; APIs und Worker-Synchronisation behalten die technischen Pfadnamen bei (`/opencode/config`).

## Tabs der Oberfläche ↔ Konfigurationsfelder

| Abschnitt     | Tab                          | Konfiguration / Secrets                                                                                                                                                                             |
| ------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Basis         | Allgemein                    | `username`, `theme`, `model` (Auswahl aus bekannten Providern/Modellen), `share`, `keybinds`, `tui`, `server`                                                                                       |
| Basis         | Modelle                      | Erlauben/Verbieten in der Oberfläche + Auswahl aus bekannten Providern/Modellen → `enabled_providers` / `disabled_providers` / `model_allow` / `model_deny`                                         |
| Basis         | Provider                     | `providers` + Secrets für Zugangsdaten; Katalogmodelle sind für integrierte Provider schreibgeschützt                                                                                               |
| Erweiterungen | MCP                          | `mcp_allow` / `mcp_deny` + `mcp.servers` + Secrets/OAuth; Auswahl aus dem Registry-Katalog (integriert oder benutzerdefiniert)                                                                      |
| Erweiterungen | Skills & Anweisungen         | `skills`, `instructions`                                                                                                                                                                            |
| Erweiterungen | Befehle & Plugins            | `commands`, `plugins`                                                                                                                                                                               |
| Erweiterungen | Agents                       | `agents`                                                                                                                                                                                            |
| Erweiterungen | Referenzen                   | `references`                                                                                                                                                                                        |
| Sicherheit    | Berechtigungen & Richtlinien | `permissions`, `experimental.policies`                                                                                                                                                              |
| Sicherheit    | Webverkehr                   | `egress` (`mode`, `allow_hosts`, `deny_hosts`, `deny_url_patterns`, `network_allow`, `block_private_networks`, `block_ip_literals`, `log_allowed`); siehe [Egress-Filterung](./egress-filtering.md) |
| Sicherheit    | Nachrichtenfilter            | `message_filters` (Regex-Regeln mit `drop` / `replace` / `flag`); siehe [Nachrichtenfilter](./message-filters.md)                                                                                   |
| Laufzeit      | Websuche & Netzwerk          | `websearch`; Netzwerk → Secrets `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`                                                                                                      |
| Laufzeit      | Komprimierung                | `compaction`                                                                                                                                                                                        |
| Laufzeit      | Formatter & Anhänge          | `formatter`, `media` / Limits für Anhänge                                                                                                                                                           |
| Laufzeit      | Vorwärmen                    | `warming`                                                                                                                                                                                           |
| Laufzeit      | Tool-Ausgabe                 | `tool_output`                                                                                                                                                                                       |
| Erweitert     | Overrides                    | JSON der Ebene in `overrides` (wird über die strukturierte `config` gelegt; dieselben Vererbungssperren)                                                                                            |

Modi: **Strukturiert** (vertikale Tabs nach Abschnitten) und **Roh-JSON**. Beide setzen die Vererbung durch.

Innerhalb einer Ebene ist die bearbeitbare Fläche `compose(config, overrides)`: Die strukturierten Tabs bearbeiten `config`, **Erweitert → Overrides** bearbeitet `overrides`. **Konfigurations-JSON** (Rohmodus) zeigt dieses zusammengesetzte Overlay. Beim Speichern im Rohmodus wird das JSON in `config` übernommen und `overrides` geleert.

## Vererbung

- **Ersetzen + Sperren:** `permissions`, Erlaubnis-/Sperrlisten für Provider, Erlaubnis-/Sperrlisten für Modelle, Erlaubnis-/Sperrlisten für MCP (`mcp_allow` / `mcp_deny`), `experimental.policies` und ähnliche Sicherheitswurzeln. Ist ein Wert auf der übergeordneten Ebene vorhanden, ist der Pfad für untergeordnete Ebenen gesperrt.
- **Explizite Sperren (Global / Workspace):** Jede Ebene kann ein Array `locks` mit JSON Pointern speichern (z. B. `/model`, `/skills`, `/tabs/mcp`). Sperren gelten für **diese Ebene und** die darunterliegenden Ebenen, **auch wenn der übergeordnete Wert nicht gesetzt ist**. Tab-Sperren nutzen `/tabs/{id}` und erweitern sich auf alle Felder dieses Tabs. Die Umgebung kann keine Sperren anlegen.
- **Egress (`egress`, Tab-Sperre `/tabs/egress`):** Die Skalare `mode`, `block_private_networks`, `block_ip_literals`, `log_allowed` werden **durch Vorhandensein gesperrt** (die höchste Ebene, die einen davon setzt, sperrt ihn für die unteren Ebenen). Die Listen `allow_hosts`, `deny_hosts`, `deny_url_patterns`, `network_allow` sind **additiv** (untere Ebenen ergänzen, entfernen aber nie). Verbieten hat Vorrang vor Erlauben; eine leere Erlaubnisliste bedeutet keine Einschränkung.
- **Nachrichtenfilter (`message_filters`, Tab-Sperre `/tabs/message_filters`):** Regeln sind über global → Workspace → Umgebung additiv; geerbte Regeln lassen sich weder entfernen noch bearbeiten. Das restriktivste Ergebnis gilt (`drop` > `replace` > `flag`). Muster mit verschachtelten Quantoren (ReDoS-Risiko) werden abgelehnt.
- **Map-Merge:** `providers`, `mcp.servers`, `commands`, `agents`, `references`, `formatter` (Objekt): Die Schlüssel der übergeordneten Einträge werden geerbt; untergeordnete Ebenen können neue Schlüssel hinzufügen und bei geerbten Schlüsseln `disabled` / `hidden` setzen (tiefe Zusammenführung), sofern die Wurzel der Map nicht explizit gesperrt ist. `formatter: false` auf der übergeordneten Ebene sperrt die Formatter vollständig. Ist ein geerbter Map-Eintrag durch Erlauben/Verbieten (auf dieser oder einer höheren Ebene) untersagt, schreiben der Editor und der **Backend-PUT** einen Platzhalter `{ disabled: true }` in das Overlay (die Checkbox kann dies nicht überschreiben). Lokale untersagte Einträge werden aus dem Overlay **gelöscht**.
- **Array-Verkettung:** `skills`, `instructions`, `plugins`: Die Einträge der übergeordneten Ebene werden gestapelt, untergeordnete Ebenen hängen an (Skills werden bei der Worker-Synchronisation in OpenCode-`{ paths, urls }` umgewandelt), sofern die Wurzel des Arrays nicht explizit gesperrt ist.
- Antworten enthalten `locks` (diese Ebene), `lockedPaths` (von höheren Ebenen, durch Vorhandensein + erweiterte explizite Sperren) und `inheritedAdditive`.
- Gesperrte Felder, Listen und Tabs bleiben auf der sperrenden Ebene und auf untergeordneten Ebenen **sichtbar** und **schreibgeschützt** (dieselbe Darstellung wie bei Sperren durch Vorhandensein, wenn eine übergeordnete Ebene einen Wert gesetzt hat). Die Umgebung kann MCP-Server weiterhin authentifizieren, wenn MCP gesperrt ist. Beim Anwenden einer expliziten Sperre wird der Pfad zuerst auf den geerbten bzw. Standardwert **zurückgesetzt** (das Overlay dieser Ebene wird geleert), sodass die Sperre den ursprünglichen Wert festschreibt und keine ausstehende Änderung.
- Abschnittsüberschriften verschwinden nur, wenn in diesem Abschnitt aus anderen Gründen keine Bedienelemente mehr übrig sind (nicht wegen Sperren).
- Der Roh-JSON-Modus und die erweiterten Overrides prüfen Overlays nach denselben Regeln (`validateOverlayAgainstHeredity`). Netzwerk-Secret-Schlüssel berücksichtigen Sperren unter `/secrets/{KEY}`.

Die Worker-Synchronisation wendet die effektive Konfiguration über `PATCH /global/config` an (dauerhafte globale OpenCode-Konfiguration). Bei einem PUT auf einen Agenten geschieht das sofort beim Speichern; bei einer Kaskade von Workspace oder global wird ein erster Batch sofort verarbeitet; BullMQ wiederholt ausstehende/fehlgeschlagene Ziele etwa alle `OPENCODE_CONFIG_SYNC_INTERVAL_MS` (Standard 30s).

OpenCode beantwortet diesen PATCH, bevor es neu lädt: Es verwirft seine Instanzen erst danach, und Requests, die in der Zwischenzeit eintreffen, laufen noch auf der alten Instanz mit der alten Konfiguration. Hat sich die gespeicherte Konfiguration tatsächlich geändert, wartet der Manager deshalb auf das OpenCode-Ereignis `global.disposed` (globaler Ereignisstrom, höchstens `OPENCODE_CONFIG_RELOAD_TIMEOUT_MS`, Standard 60 s), bevor die Synchronisation als angewendet gilt, und startet die neue Instanz sofort. Konfigurationssynchronisationen und MCP-Autorisierungsaufrufe derselben Umgebung laufen im Manager nacheinander (ein Autorisierungsaufruf wartet bis zu `OPENCODE_AGENT_OPERATION_WAIT_MS`, Standard 60 s, und antwortet dann mit 409).

## Konfiguration nur in V2

Gespeicherte Overlays und Worker-Payloads verwenden ausschließlich die Feldnamen von OpenCode **V2**.

| Nicht verwenden (V1 / Legacy)       | Ersatz in V2                     |
| ----------------------------------- | -------------------------------- |
| `provider`                          | `providers`                      |
| `permission`                        | `permissions` (geordnete Regeln) |
| `agent` / `mode` auf oberster Ebene | `agents`                         |
| `plugin`                            | `plugins`                        |
| `command` (Wurzel im Singular)      | `commands`                       |
| `snapshot` / `attachment`           | `snapshots` / `media`            |
| Boolesche Map `tools`               | über `permissions` ausdrücken    |
| `autoshare`                         | `share: "auto"`                  |
| Flaches `mcp.<name>`                | `mcp.servers.<name>`             |
| MCP-OAuth in CamelCase              | snake_case (`client_id`, …)      |

- **PUT** lehnt unzulässige V1-Wurzeln mit einer eindeutigen Fehlermeldung ab, die die umzubenennenden Schlüssel auflistet.
- **GET / Synchronisation** führen `migrateConfigV1ToV2` aus, damit Legacy-Zeilen weiterhin geladen werden; beim Speichern wird V2 gespeichert.
- Die Erlaubnis-/Sperrlisten für Modelle aus der Oberfläche werden zu `enabled_providers` / `disabled_providers` / `providers.*.whitelist` / `providers.*.blacklist` (die Sperrliste hat Vorrang). Leere Platzhalter `providers.*.models` werden zu `whitelist`-IDs im Wire-Format (OpenCode verwirft leere Modellobjekte). Lokale nicht erlaubte Einträge der Provider-Map werden aus dem bearbeitbaren Overlay entfernt; geerbte werden mit `disabled: true` markiert (der Platzhalter ist im übermittelten Overlay enthalten; das Wire-Format bildet ihn auf `disabled_providers` ab).
- Die Erlaubnis-/Sperrlisten für MCP aus der Oberfläche (`mcp_allow` / `mcp_deny`) gibt es **nur in der Plattform** (OpenCode hat keine eigene MCP-Whitelist/-Blacklist). Bei der Synchronisation filtern sie `mcp.servers` (die Sperrliste hat Vorrang; leere Erlaubnisliste = keine Einschränkung; das Token `custom` steuert Server außerhalb des Katalogs) und werden aus dem Wire-Payload entfernt. Aus dem Katalog übernommene Einträge speichern zur Einordnung einen Namen `registry`, der nur für die Oberfläche dient; die Zuordnung für Erlauben/Verbieten erfordert einen `registry`-Wert, dessen `mcpServerConfigKey` dem Map-Schlüssel entspricht (nur Schlüssel bzw. Rückumwandlung von `__` gelten nicht als vertrauenswürdig). Bei jedem PUT auf den Controller werden Overlays erneut bereinigt (bei Teilaktualisierungen auch die gespeicherten Zeilen): `registry` wird entfernt, sofern der Transport des Eintrags nicht zu einem Katalogeintrag passt. Die effektive Worker-Synchronisation auf dem Controller bereinigt vor `prepareConfigForSync` erneut gegen den Katalog. Lokale nicht erlaubte Server werden aus dem bearbeitbaren Overlay entfernt; geerbte nicht erlaubte Server werden stattdessen mit `disabled: true` markiert (der Platzhalter bleibt in der übermittelten Konfiguration erhalten).
- **Das Backend wendet** dieselben Regeln der Erlaubnis-/Sperrlisten bei jedem PUT auf global / Workspace / Agent über `enforceAllowDenyOnOverlay` (gemeinsames Hilfsmodul) **immer erneut an**, unabhängig von der Oberfläche. Das umfasst MCP-Server, Provider, Verweise in den Erlaubnis-/Sperrlisten für Modelle sowie die Standardwerte `model` / `small_model`. Vererbungs-, V1-Schlüssel- und Zugangsdatenprüfungen laufen bereits auf demselben Pfad. Der Editor ergänzt geerbte Deaktivierungs-Platzhalter beim Laden additiv (Einträge der besitzenden Ebene bleiben erhalten, bis Erlauben/Verbieten bearbeitet oder gespeichert wird).
- Die Worker-Synchronisation (`prepareConfigForSync`) wandelt das gespeicherte V2-Overlay in das Wire-Format der OpenCode-Konfiguration um: Wurzeln im Singular (`provider`, `agent`, `command`, `plugin`, `permission`, `snapshot`, `attachment`, `autoupdate`), Skills `{paths,urls}`, flaches `mcp`, MCP `disabled`→`enabled`, Agent `system`/`disabled`→`prompt`/`disable`, Befehl `subagent`→`subtask`, Komprimierung `keep.tokens`/`buffer`→`preserve_recent_tokens`/`reserved`; nicht unterstützte Wurzeln werden entfernt (`worktree`, `warming`, `websearch`, `mcp_allow`, `mcp_deny`, …). Der Endpunkt `/sync` des Agent Managers führt `prepareConfigForSync` immer erneut aus und verwirft `registry`-Angaben (kein lokaler Katalog). Da OpenCode bei `PATCH /global/config` die Map `mcp` zusammenführt (und Löschungen per `null` ablehnt), liest die Synchronisation per GET die aktuelle Worker-Konfiguration und ergänzt Grabsteine `{ enabled: false }` für MCP-Schlüssel, die nicht mehr im gewünschten Wire-Format enthalten sind, damit Entfernungen durch Erlauben/Verbieten wirksam werden. Gewünschte Schlüssel, die zuvor als Grabstein markiert waren, werden mit `enabled: true` erneut gesendet, damit der PATCH-Merge sie wiederherstellt.

## Netzwerk

Proxy- und CA-Einstellungen sind **keine** JSON-Konfiguration. Das Panel „Netzwerk“ schreibt reservierte Schlüssel in die
**Secrets**-Map der Ebene (`HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`). Globale Netzwerk-Secrets werden in die
Worker-Synchronisation übernommen, wenn die Ebenen Workspace bzw. Agent sie nicht setzen.

Bei der Synchronisation überträgt der Agent Manager diese Werte in die Container-Umgebung, sobald sie sich ändern. Container mit der [eingebundenen Umgebung](./agent-management.md#umgebungsvariablen) werden an Ort und Stelle neu gestartet; Legacy-Container werden einmalig neu erstellt und migriert.
Ein inline angegebenes PEM für `NODE_EXTRA_CA_CERTS` wird in eine Datei im Container geschrieben; die Umgebungsvariable verweist auf diesen Pfad.
API-Schlüssel der Provider laufen weiterhin über das Live-`auth.set` von OpenCode und erfordern keinen Neustart.

## Zugangsdaten der Provider

Auch die API-Schlüssel der Provider sind **Secrets** der Ebene und keine OpenCode-Konfiguration. Integrierte Provider befüllen `providers.<id>.env` mit den Namen der Umgebungsvariablen aus dem Katalog; die Oberfläche zeigt pro Variablenname ein Passwortfeld (nach demselben Muster wie „Netzwerk“). Die Werte werden unter diesen Variablennamen in der Secrets-Map gespeichert. Die Worker-Synchronisation wendet sie so an:

- OpenCode `auth.set(providerId)`: Variablennamen nach dem Muster `*_API_KEY` / `*_TOKEN` / … werden zum ApiAuth-`key`; andere Werte werden zu ApiAuth-`metadata` (z. B. `AZURE_RESOURCE_NAME` → `resourceName`)
- Container-Umgebung für jeden konfigurierten `env`-Namen eines Providers (OpenCode liest z. B. `AZURE_RESOURCE_NAME` auch aus der Prozessumgebung; eine Änderung startet den Container neu, siehe [Umgebungsvariablen](./agent-management.md#umgebungsvariablen))
- Die Auflösung akzeptiert sowohl die Wurzel `providers` der Oberfläche als auch die Wurzel `provider` des Wire-Formats

Netzwerkschlüssel werden bei auth.set übersprungen (Proxy/CA bleiben reine Umgebungsvariablen). Secrets in einem PUT werden als Patch zusammengeführt: Eine leere Zeichenkette löscht einen Schlüssel; weggelassene Schlüssel bleiben unverändert.

## MCP-Server und Zugangsdaten

MCP-Server liegen unter `mcp.servers`. Integrierte Einträge lassen sich aus dem Katalog der offiziellen
[MCP Registry](https://registry.modelcontextprotocol.io/docs) übernehmen (`GET /opencode/mcp-servers`).
Die Übernahme aus dem Katalog schreibt `command` / `url`, nicht geheime `environment` / `headers`, **Namenslisten** `secretEnv` /
`secretHeaders` und einen Namen `registry`, der nur für die Oberfläche dient (im Wire-Format entfernt). Geheime **Werte**
(Umgebungsvariablen, Header, OAuth-`client_secret`) liegen in der Secrets-Map der Ebene und nie im JSON der Konfiguration
(Schlüssel, die nach Zugangsdaten aussehen, werden dort abgelehnt).

Die Plattformlisten `mcp_allow` / `mcp_deny` (Registry-Namen und/oder der Literalwert `custom`) steuern, welche Marktplatz-Server
in den Vorschlagslisten erscheinen und ob benutzerdefiniertes MCP angeboten wird. Leere Erlaubnisliste = keine Einschränkung;
leere Sperrliste = keine Einschränkung; bei Überschneidungen hat die Sperrliste Vorrang. Bei der Worker-Synchronisation werden nicht erlaubte Server
aus der effektiven MCP-Map entfernt, bevor OpenCode sie erhält.

Worker-Synchronisation:

- Führt vor `PATCH /global/config` die Secret-Werte in `mcp.<name>.environment` / `headers` / `oauth.clientSecret` des Wire-Formats zusammen
- Bildet OAuth-Felder der Oberfläche in snake_case (`client_id`, …) auf CamelCase von OpenCode ab und lässt nur erlaubte MCP-Felder zu
  (`additionalProperties: false` bei OpenCode `McpLocalConfig` / `McpRemoteConfig`)
- Übernimmt `secretEnv`-Namen als Docker-Container-`Env` (lokale MCP-Kindprozesse erben sie)
- OAuth-Client-Secrets nutzen Schlüssel mit Namensraum `mcp.<serverKey>.oauth.client_secret`

### Interaktive MCP-Authentifizierung (nur Umgebung)

OpenCode stellt den Live-Verbindungsstatus von MCP über `GET /mcp` bereit (`connected` | `disabled` | `failed` |
`needs_auth` | `needs_client_registration`). Die Konfiguration der Umgebung (Agent) kann interaktives OAuth starten:

| Controller                                                                                              | Manager                      | OpenCode                                                                                                         |
| ------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET …/agents/:agentId/opencode/mcp`                                                                    | `GET …/opencode/mcp`         | `GET /mcp`                                                                                                       |
| `POST …/opencode/mcp/:name/auth`                                                                        | gleich (+ `{ redirectUri }`) | `oauth.redirectUri` patchen, dann `POST /mcp/{name}/auth`                                                        |
| `POST …/opencode/mcp/:name/auth/callback` `{ code, state, iss? }`                                       | gleich (`{ code }`)          | `POST /mcp/{name}/auth/callback` `{ code }`                                                                      |
| `DELETE …/opencode/mcp/:name/auth`                                                                      | gleich                       | `DELETE /mcp/{name}/auth`                                                                                        |
| **Öffentlich** `GET /clients/:clientId/agents/:agentId/opencode/mcp/:name/oauth/callback` (ohne `/api`) | —                            | prüft HMAC + ausstehenden Ablauf (`state`, `iss`), leitet `code` per Proxy an `auth/callback` des Workers weiter |

Bei „Authentifizieren“ erzeugt der Controller eine signierte Redirect-URL (`exp` + HMAC-`sig` über
`MCP_OAUTH_CALLBACK_SECRET`), setzt sie als `oauth.redirectUri` des Workers und öffnet dann den
IdP. Der IdP leitet zum öffentlichen Callback zurück (nicht zum Standard `127.0.0.1:19876` von OpenCode).

Da `POST /mcp/{name}/auth/callback` von OpenCode nur den `code` annimmt, prüft der Controller die
Autorisierungsantwort selbst, bevor er den Code weitergibt:

- Bei „Authentifizieren“ speichert er einen **ausstehenden Ablauf** pro Workspace, Umgebung und MCP-Server
  (`mcp_oauth_pending_flows`, 10 Minuten, ein neuerer Start ersetzt ihn): den SHA-256-Hash des OAuth-`state` aus
  der Autorisierungs-URL von OpenCode (abgeglichen mit `oauthState`) und den Origin des Autorisierungs-Endpunkts.
  Ohne `state` wird der Start abgelehnt.
- Der öffentliche Callback verlangt `state` und verbraucht den Ablauf genau einmal (ein falscher `state` lässt ihn unverändert). Sendet der
  Autorisierungsserver ein `iss` nach RFC 9207 (MCP-Autorisierung 2026-07-28), muss es ein http(s)-Issuer
  ohne Query/Fragment auf dem Origin des Autorisierungs-Endpunkts sein; andernfalls wird der Code nicht weitergeleitet.
- Mehrfach vorhandene oder nicht als Zeichenkette übergebene Query-Parameter werden abgelehnt.
- Der Bearer-Endpunkt `POST …/opencode/mcp/:name/auth/callback` (eine eingefügte Autorisierungsantwort) wendet
  dieselben Prüfungen an: Er verlangt `state`, nimmt das optionale `iss` an und verbraucht denselben ausstehenden Ablauf.

Solange die Konfiguration der Umgebung noch angewendet wird (Synchronisationsziel `pending`), werden „Authentifizieren“ und die
eingefügte Antwort mit **409** abgelehnt; so läuft OAuth nie gegen die vorherige Worker-Konfiguration (z. B.
ohne den neuen Server oder mit der Standard-Redirect-URI von OpenCode). GET/PUT der Umgebung liefert dafür die Zusammenfassung `sync`.

Umgebungsvariablen:

- `MCP_OAUTH_CALLBACK_SECRET`: erforderliches HMAC-Secret
- `MCP_OAUTH_PUBLIC_BASE_URL`: öffentlicher Origin des Controllers mit einem **nicht privilegierten** Port
  (OpenCode bindet ihn im Agenten). Beispiel: `http://localhost:3100`.
  Von Decabill bereitgestellte Controller setzen `http://{fqdn}:3100` und ein zufälliges Callback-Secret.

Der Editor der Umgebung zeigt den Runtime-Status als Badge in der Zeile und in der aufgeklappten Zeile eine Schaltfläche „Authentifizieren“
(deaktiviert, wenn eine Verbindung besteht, sowie während die Konfiguration gespeichert oder angewendet wird; der Editor prüft den
Synchronisationsstatus, bis dies abgeschlossen ist). Nach „Authentifizieren“ bietet die aufgeklappte Zeile ein Feld für die Adresse, auf der die Anmeldung
geendet hat: Konnte der Browser den öffentlichen Callback nicht erreichen, schließt das Einfügen dieser Adresse die
Autorisierung mit denselben Prüfungen ab.

Der Job `opencode-mcp-servers.refresh` durchläuft **alle** Cursor-Seiten des Upstreams von
`GET /v0.1/servers?version=latest`, fügt Zeilen ein bzw. aktualisiert sie und löscht veraltete Zeilen. Ist die
Tabelle leer, reiht der Bootstrap einen Job ein.

## Modelle der Provider

Die Modellauswahl der Umgebung lädt ihren Katalog über den vom Worker bereitgestellten Modell-Endpunkt. Sobald effektive Konfiguration und Secrets erfolgreich synchronisiert sind (einschließlich geerbter Änderungen von Workspace oder global), sendet der Manager `opencodeConfigSynced`, und die Konsole lädt die zuvor angeforderten Kataloge für Modelle und Slash-Befehle neu. Auch beim erneuten Verbinden eines Workspaces werden diese Kataloge aktualisiert; Änderungen erfordern daher kein Neuladen der Seite mehr.

Der Job `opencode-providers.refresh` speichert die Liste der Modell-IDs und -Namen von models.dev für jeden Provider in `opencode_providers.models`. Integrierte Provider mit nicht leerer Katalogliste zeigen im Tab „Provider“ ein gesperrtes Panel „Modelle“. Benutzerdefinierte Provider (und Katalogeinträge ohne Modelle) behalten den Freitext-Editor „eine Modell-ID pro Zeile“, der `providers.<id>.models` schreibt. Ist die Katalogtabelle beim Start leer **oder** haben alle Zeilen leere `models`, wird einmalig eine Bootstrap-Aktualisierung eingereiht.

## Synchronisation

- Antworten auf `GET`/`PUT` enthalten `config` und `overrides` (bearbeitbare Felder pro Ebene) sowie `effective`: die vollständige Zusammenführung der drei Ebenen, nachdem jede Ebene zu `compose(config, overrides)` zusammengesetzt wurde (Agent → Workspace → global).
- GET/PUT für Agenten enthält zusätzlich `sync`: den dauerhaften Status des Synchronisationsziels pro Agent (`pending` | `synced` | `failed`), Revisionen und den letzten Fehler.
- PUTs auf Konfiguration oder Secrets setzen die Synchronisationsziele der betroffenen Agenten auf `pending` (gewünschter Revisions-Hash aus effektiver Konfiguration + Secrets) und versuchen dann, die Änderung für laufende Agenten sofort anzuwenden.
- BullMQ `opencode-config-sync.coordinator` / `.unit` wiederholen Ziele mit `pending` und `failed` (z. B. bei gestopptem Container oder kurzem Aussetzer von OpenCode `/config`).
- `POST …/opencode/config/sync` des Managers liefert `{ ok, defer?, error? }` und meldet nie stillschweigend Erfolg, wenn nichts angewendet wurde. Fehlt der Container, bleibt das Ziel `pending` (`defer: true`).
- Eine PUT-Kaskade von Workspace oder global setzt alle betroffenen Agenten auf ausstehend (seitenweise; keine feste Obergrenze für Agenten) und verarbeitet einen ersten Batch sofort.
- Anlegen, Starten und Neustarten eines Agenten setzen die Ziele für Konfiguration und Ebenendateien auf ausstehend, schreiben die VFS-Dateien der Ebenen und führen die vollständige Zusammenführung der drei Ebenen samt Secrets-Synchronisation aus (gesteuert vom Controller; der Manager überträgt keine agentenspezifischen Plattformstandards mehr).
- Fehler beim Schreiben der Ebenendateien werden als `failed` gespeichert und von `opencode-layer-files-sync` erneut versucht (ausstehend + fehlgeschlagen).

## Slash-Vorschläge im Chat

Wenn Sie im Chat `/` eingeben, öffnet sich eine Vorschlagsliste aus der Befehls-Registry von OpenCode im Worker (`GET /command`), per Proxy bereitgestellt als:

- Manager: `GET /agents/:id/opencode/config/commands`
- Controller: `GET /clients/:id/agents/:agentId/opencode/config/commands`

Diese Registry führt zusammen (Priorität nach OpenCode):

1. Integrierte Befehle: `init`, `review`
2. Konfigurations- bzw. Markdown-Befehle (`commands` in unserem Overlay; im JSON von OpenCode `command`)
3. MCP-Prompts (als Slash-Befehle registriert)
4. Skills (niedrigste Priorität; bei Namenskonflikten übersprungen)

Nicht in der Slash-Registry enthalten (eigene Eingabesyntax): Dateierwähnungen mit `@` und die Shell-Ersetzung per Vorlage `` !`bash` ``. Bedienelemente der TUI wie `/undo` / `/help` gehören ebenfalls nicht zu `GET /command`.

Ist die Liste des Workers leer oder nicht erreichbar, greift die Konsole auf die Schlüssel von `commands` aus der effektiven Konfiguration bzw. dem Overlay sowie die beiden integrierten Befehle zurück.

## Pfadlisten und Ebenendateien

Skills, Anweisungen, Referenzen (lokaler Pfad) und Plugin-Pakete nutzen strukturierte `fpc-list`-Zeilen:

- Geerbte additive Einträge sind schreibgeschützt (kein Bearbeiten, Entfernen oder Öffnen).
- Zeilen des lokalen Overlays lassen sich hinzufügen, bearbeiten und entfernen.
- URLs öffnen sich in einem neuen Browser-Tab.
- Lokale Pfade der **aktuellen** Ebene öffnen sich wie eingegeben (keine Umschreibung auf `.agenstra/layer/...`), unabhängig davon, ob es Dateien oder Verzeichnisse sind.

### Virtuelles Dateisystem der Ebenen

| Ebene     | Editor                                     | Speicherung                                                      | Ausgabe                                                                                                                                                                                                               |
| --------- | ------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Global    | IDE-Dialog der Admin-Ebene (Baum + Monaco) | `opencode_layer_files` (scope=global, Inhalt mit AES-256-GCM)    | Alle Agenten; absolute Pfade (`/…`) werden per Docker-Exec als Root installiert, gehören weiterhin Root und haben den Modus `u=rwX,go=rX` (für OpenCode lesbar, aber nicht beschreibbar); relative Pfade unter `/app` |
| Workspace | IDE-Dialog der Ebene im Chat               | `opencode_layer_files` (scope=workspace, Inhalt mit AES-256-GCM) | Alle Agenten dieses Clients; relative Pfade oder absolute Pfade unterhalb von `/app`, `/home/agenstra/.config/opencode` oder `/opt/skills` (sonst 400)                                                                |
| Umgebung  | Studio `/editor?file=`                     | Datei-API `/app` des Agenten                                     | Nur dieser Agent                                                                                                                                                                                                      |

APIs:

- `GET /admin/opencode/config/files?path=`: untergeordnete Einträge auflisten
- `POST /admin/opencode/config/files`: Datei oder Verzeichnis anlegen
- `GET/PUT/DELETE /admin/opencode/config/files/*path`
- Für den Workspace dieselben Endpunkte unter `/clients/:id/opencode/config/files`

Das Speichern einer **Datei** einer Ebene wird über die controllerinterne **`system-files`**-API des Agent Managers verteilt (nicht über die benutzerseitige, auf den Workspace beschränkte Datei-API); übergeordnete Verzeichnisse werden beim Schreiben mit `mkdir -p` angelegt. Verzeichnismarker werden über `createSystemFileOrDirectory` (`mkdir -p`) geschrieben. Absolute Ebenenpfade dürfen innerhalb des Containers keinen symbolischen Links folgen und keine geschützten Systembäume betreffen (`/etc`, `/usr`, `/bin`, `/sbin`, `/lib*`, `/boot`, `/dev`, `/proc`, `/sys`, `/root`, `/run`, `/var`, `/opt/workspace`); solche Einträge werden mit dem Fehler des Managers als `failed` markiert. Das Öffnen bzw. Sicherstellen eines Konfigurationspfads ruft `POST .../files/ensure` auf (mkdir -p für übergeordnete Verzeichnisse + Blatt) und **setzt diesen Pfad anschließend in den Agent-Containern zurück**: Belegt kein anderes VFS den Pfad oder Unterpfade, wird der Ordner gelöscht und aus dem VFS neu erstellt; definiert ein anderes VFS Pfade darunter, bleiben diese erhalten und nur verwaiste Einträge werden entfernt. Danach werden die zutreffenden Ebeneneinträge unter dem Pfad erneut geschrieben. Anlegen, Starten und Neustarten eines Agenten ziehen ebenfalls die zutreffenden Ebeneneinträge und übertragen die vollständig zusammengeführte OpenCode-Konfiguration (global → Workspace → Agent). PUTs auf die globale und die Workspace-Konfiguration geben dieselbe effektive Konfiguration kaskadierend an alle betroffenen Agenten weiter.

Der frühere Dateibaum für die Provider-Konfiguration (`/clients/…/config`, `context=config`) wurde entfernt.

## Implementierung

- Editor, Dateien und Beschriftungen der Einstellungen: Contributor `opencode` (`libs/domains/agenstra/contributors/opencode/console`)
- Strukturierte Listen und Formulare für Provider, MCP, Befehle, Plugins, Agents, Referenzen, Berechtigungen/Richtlinien, Formatter, Komprimierung, Vorwärmen, Medien und Websuche; Roh-JSON bleibt ein Modus für das vollständige Overlay
- Gemeinsames Hilfsmodul für Zusammenführung und Vererbung: `@forepath/agenstra/shared/util-opencode-config`
- Integrierter Katalog der LLM-Provider: Postgres-Tabelle `opencode_providers`, bereitgestellt über die authentifizierten Endpunkte
  `GET /opencode/providers` (`clients:read`, optional `search` / `limit` / `offset`) und
  `GET /opencode/providers/{id}`. Aktualisiert von [models.dev](https://models.dev/) über den BullMQ-Job
  `opencode-providers.refresh` (`OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS`, Standard 24h). Ist die Tabelle beim Start
  leer, wird einmalig ein Bootstrap-Job eingereiht. Die Vorschlagsliste im Tab „Provider“ durchsucht
  den Katalog; in der Ebene referenzierte IDs werden mit `GET …/{id}` geladen. Die Auswahl der Erlaubnis-/Sperrlisten für Modelle
  nutzt denselben bedarfsgesteuerten Cache; IDs benutzerdefinierter Provider bleiben Freitext.
- Integrierter Katalog der MCP Registry: Postgres-Tabelle `opencode_mcp_servers`, bereitgestellt über die authentifizierten Endpunkte
  `GET /opencode/mcp-servers` (`clients:read`, optional `search` / `limit` / `offset`) und
  `GET /opencode/mcp-servers/{name}`. Aktualisiert aus der
  [offiziellen MCP Registry](https://registry.modelcontextprotocol.io/docs) über den BullMQ-Job
  `opencode-mcp-servers.refresh` (vollständiger Durchlauf über `nextCursor`). Ist die Tabelle beim Start leer, wird
  einmalig ein Bootstrap-Job eingereiht. Die Vorschlagsliste im Tab „MCP“ durchsucht die Registry; konfigurierte Server
  werden beim Laden über ihren Registry-Namen ergänzt.
- Interaktive MCP-Authentifizierung der Umgebung: `GET/POST/DELETE …/agents/:agentId/opencode/mcp…` leitet
  den `/mcp`-Status von OpenCode sowie Start/Callback/Entfernen von OAuth per Proxy weiter (Editor der Agent-Konfiguration, nur Ebene „Umgebung“).

## Referenzen

- [OpenCode-V2-Konfiguration](https://opencode.ai/v2/docs/config/)
- [OpenCode-Provider](https://opencode.ai/docs/providers/)
- [MCP Registry](https://registry.modelcontextprotocol.io/docs)
- Gemeinsames Hilfsmodul: `libs/domains/agenstra/shared/util-opencode-config`
- Provider-Katalog: `libs/domains/agenstra/shared/util-opencode-providers` (nur Typen/Hilfsfunktionen)
- MCP-Katalog: `libs/domains/agenstra/shared/util-opencode-mcp-servers` (Typen/Hilfsfunktionen / Seed)
- Backend-Kataloge: `OpencodeProvidersCatalogService` + `opencode_providers`;
  `OpencodeMcpServersCatalogService` + `opencode_mcp_servers`
