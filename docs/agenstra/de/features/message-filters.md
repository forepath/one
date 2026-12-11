<!-- nav: Nachrichtenfilter -->

# Nachrichtenfilter

Agenstra wertet **regex-basierte Nachrichtenfilter** für den Chat-Verkehr zwischen Benutzern und Agenten aus. Die Filter gehören zur mehrschichtigen [Agent-Konfiguration](./agent-configuration.md) unter dem Wurzelschlüssel **`message_filters`** und folgen damit derselben Vererbung **global → Workspace → Umgebung** wie andere Sicherheitsrichtlinien. Die früheren eigenständigen Filterregel-APIs und die zugehörige Admin-Seite wurden entfernt.

## Übersicht

- **Wo sie erstellt werden** In der Konsole unter **Agent-Konfiguration** (`/agent-config`) für die globale Ebene sowie in den Modals für die Agent-Konfiguration von Workspace und Umgebung in der Chat-Ansicht. Öffnen Sie **Sicherheit → Nachrichtenfilter**.
- **Wo sie durchgesetzt werden** Im Agent-Manager, synchron für jede Chat-Nachricht. Der Controller ermittelt die wirksame Regelliste und überträgt sie bei jeder Konfigurationssynchronisierung an den Manager.
- **Keine eigenen Endpoints** Die Regeln werden im Konfigurationsdokument der jeweiligen Ebene gespeichert (`GET/PUT /admin/opencode/config`, `/clients/:id/opencode/config`, `/clients/:id/agents/:agentId/opencode/config`). Die alten Routen `/filter-rules` (Controller) und `/agents-filters` (Manager) existieren nicht mehr.

## Aufbau einer Regel

Jede Regel ist ein Objekt im Array `message_filters`:

| Feld          | Erforderlich  | Beschreibung                                                        |
| ------------- | ------------- | ------------------------------------------------------------------- |
| `name`        | ja            | Eindeutig innerhalb der Ebene (max. 120 Zeichen)                    |
| `pattern`     | ja            | Regulärer Ausdruck in JavaScript (max. 2000 Zeichen)                |
| `flags`       | nein          | Teilmenge von `g i m s u y d` (Standard: `g`)                       |
| `direction`   | nein          | `incoming`, `outgoing` oder `bidirectional`                         |
| `action`      | ja            | `drop`, `replace` oder `flag`                                       |
| `replacement` | bei `replace` | Ersatztext (max. 2000 Zeichen)                                      |
| `enabled`     | nein          | Setzen Sie `false`, um eine Regel zu behalten, ohne sie auszuwerten |

Eine Ebene kann höchstens 200 Regeln enthalten.

## Ebenen und Vorrang

Die Regeln werden in der Reihenfolge **global → Workspace → Umgebung** ausgewertet. Untere Ebenen dürfen Regeln **anhängen**, geerbte Regeln aber weder entfernen noch bearbeiten. Es **gilt das restriktivste Ergebnis**:

1. Trifft eine **`drop`**-Regel zu, wird die Nachricht verworfen (gemeldet wird der erste Treffer nach Ebenenvorrang).
2. Andernfalls schreibt jede zutreffende **`replace`**-Regel die Nachricht um, und zwar in Vorrangreihenfolge.
3. Andernfalls markiert jede zutreffende **`flag`**-Regel die Nachricht; der Inhalt bleibt unverändert.

Der gesamte Tab lässt sich auf der globalen oder der Workspace-Ebene mit der expliziten Sperre `/tabs/message_filters` sperren, genau wie andere Tabs (siehe [Agent-Konfiguration](./agent-configuration.md#vererbung)).

## Validierung und ReDoS-Schutz

Workspace-Manager können Regeln anlegen, die auf jede Chat-Nachricht angewendet werden. Deshalb werden die Muster beim Speichern (UI, API und Roh-JSON) und erneut beim Kompilieren validiert:

- Ungültige reguläre Ausdrücke, unbekannte Schlüssel, nicht unterstützte Flags und doppelte Namen werden abgelehnt.
- Muster mit **verschachtelten Quantoren** wie `(a+)+`, `(\w*)*` oder `(x{1,9})+` sowie **wiederholte Gruppen mit überlappenden Alternativen** wie `(a|aa)+` oder `(\w|x)*` werden abgelehnt, weil sie katastrophales Backtracking auslösen können. Wiederholte Alternativen sind zulässig, wenn jede Alternative mit einem eigenen Literalzeichen beginnt (z. B. `(foo|bar)+`).
- Für `replace`-Regeln ist `replacement` Pflicht.

## Benachrichtigungen und Statistiken

- Ein Verwerfen oder Markieren veröffentlicht die Benachrichtigung **`message_filter.triggered`** (umbenannt von `filter_rule.triggered`; siehe [Webhooks](./webhooks.md)).
- Verworfene und markierte Nachrichten fließen in die [Nutzungsstatistiken](./usage-statistics.md) ein (`filter-drops`, `filter-flags`) und werden auf der Seite **Audit** (`/audit`) als Diagramm dargestellt.
- Das Speichern einer Ebene veröffentlicht `agent_config.updated`, einschließlich der geänderten Sicherheits-Wurzelschlüssel.

## Migration von Filterregeln

Entfernt wurden die Tabelle `regex_filter_rules` (Manager) und die globalen Regeltabellen des Controllers, die Hintergrund-Jobs `filter-rules-sync` (`FILTER_RULES_SYNC_*`; ihre wiederkehrenden Valkey-Jobs werden beim Start entfernt), die Konsolenseite `/filters` und der PAT-Scope `filter_rules:write`.

Die Datenbankmigrationen übertragen bestehende Regeln automatisch:

- **Controller** Globale Regeln werden zu `message_filters`-Einträgen auf der globalen Ebene; workspace-bezogene Regeln werden jeder verknüpften Workspace-Ebene hinzugefügt (benannt `Migrated rule N (<id>)`, höchstens 200 pro Ebene). Regeln mit ungültigen Regexes, nicht unterstützten Flags oder dem Risiko katastrophalen Backtrackings werden übersprungen und im Migrationslog aufgeführt, damit Sie sie manuell neu anlegen können.
- **Manager** Bis zur ersten Synchronisierung durch den Controller nach dem Upgrade setzen bestehende Agenten weiterhin die alten Regeln des Managers durch (in die gespeicherten Nachrichtenfilter des Agenten kopiert).
- **Semantik** Die erste zutreffende Regel nach Priorität entscheidet nicht mehr allein: Es **gilt das restriktivste Ergebnis** (drop > replace > flag), und mehrere Ersetzungsregeln werden verkettet. Prüfen Sie migrierte `flag`-Regeln, die vor `drop`-Regeln stehen.
- Webhook-Abonnements für `filter_rule.triggered` werden auf `message_filter.triggered` umgestellt; die Ereignisse `filter_rule.created`, `filter_rule.updated` und `filter_rule.deleted` werden nicht mehr ausgelöst (Konfigurationsänderungen veröffentlichen `agent_config.updated`).
- Aktualisieren Sie den Controller und die Agent-Manager gemeinsam: Ein älterer Controller ruft noch den entfernten Filter-Endpoint des Managers auf.

## Weiterführende Dokumentation

- **[Agent-Konfiguration](./agent-configuration.md)** Ebenen, Tabs und Sperren
- **[Egress-Filterung](./egress-filtering.md)** Die verwandte Sicherheitsrichtlinie für ausgehenden Web-Verkehr
- **[Chat-Oberfläche](./chat-interface.md)** Woher der gefilterte Verkehr stammt
- **[Nutzungsstatistiken](./usage-statistics.md)** Kennzahlen zu verworfenen und markierten Nachrichten
- **[Webhooks](./webhooks.md)** `message_filter.triggered`
- **[Backend Agent Controller](../applications/backend-agent-controller.md)**
- **[Backend Agent Manager](../applications/backend-agent-manager.md)**

## API-Referenzen

- [Agent Controller OpenAPI](/spec/agent-controller/openapi.yaml) `/admin/opencode/config`, `/clients/{id}/opencode/config`, `/clients/{id}/agents/{agentId}/opencode/config`, `/clients/{id}/statistics/filter-drops`, `/clients/{id}/statistics/filter-flags`

---

_Validierungsgrenzen und genaue Schemas finden Sie in den OpenAPI-Spezifikationen und in der gemeinsamen Bibliothek `util-opencode-config` (`message-filters.ts`)._
