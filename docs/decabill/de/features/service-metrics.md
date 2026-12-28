<!-- nav: Service-Metriken -->

# Service-Metriken

Standarddiagramme eines Services (CPU, Netzwerk, Datenträger, Add-on-Werte) im Abschnitt **Monitoring** des Tabs **Details**. Die Diagramme liefern der Provisioning-Provider und aktive Add-ons in einem gemeinsamen Format.

## Überblick

| Quelle                | Geliefert von                                                       | Daten                                    |
| --------------------- | ------------------------------------------------------------------- | ---------------------------------------- |
| Provisioning-Provider | `getServerMetrics` am Provider-Modul (live gelesen)                 | Provider-API (alle eingebauten Provider) |
| Add-on, Typ `module`  | `getMetrics` am `BillingAddonModule`                                | Was das Modul speichert oder liest       |
| Add-on, Skript-Typ    | Optionales **Metrikskript** des Katalog-Add-ons, per SSH ausgeführt | Werte in `billing_addon_metric_samples`  |

Jede Quelle erscheint als eigene Gruppe mit Titel. Eine Quelle, die fehlschlägt oder zu lange braucht, wird als nicht verfügbar gemeldet; die anderen Quellen werden trotzdem angezeigt. Kunden sehen eine allgemeine Meldung, Admins den Fehler. Eine Quelle ohne bisherige Messwerte zeigt ihre Diagramme leer über den gewählten Zeitraum, damit erkennbar ist, welche Werte gemeldet werden.

Die Zeitraumauswahl bietet **1 Stunde**, **24 Stunden**, **7 Tage** und **30 Tage** (Standard 24 Stunden). Dieselbe Auswahl steht über dem Bereich **Monitoring** eines Containers im Container Manager.

## API

| Zielgruppe | Pfad                                                                              | PAT-Scope             |
| ---------- | --------------------------------------------------------------------------------- | --------------------- |
| Kunde      | `GET /subscriptions/{subscriptionId}/items/{itemId}/metrics?range=`               | `subscriptions:read`  |
| Admin      | `GET /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/metrics?range=` | `subscriptions:admin` |

`range` ist `1h`, `24h`, `7d` oder `30d` (Standard `24h`); andere Werte ergeben `400`. Kunden lesen nur eigene Services und nur, solange das Abonnement aktiv und nicht gesperrt ist. Admins lesen jeden Service.

Die Antwort enthält `sources`, jeweils mit `sourceType` (`provider` | `addon`), `sourceKey`, `title`, `status` (`ok` | `unavailable`), optionalem `reason` und den `charts`.

## Diagrammformat

```json
{
  "key": "cpu",
  "title": "CPU",
  "unit": "percent",
  "series": [{ "key": "cpu", "label": "CPU", "points": [[1765710000000, 3.2]] }]
}
```

- `unit`: `percent`, `bytes`, `bytes_per_second`, `ops_per_second`, `packets_per_second`, `count` oder `load`
- `points`: `[Epoch-Millisekunden, Wert]`
- Decabill bereinigt jede Quelle: höchstens 12 Diagramme pro Quelle und 8 Reihen pro Diagramm, Schlüssel `[a-z0-9._-]`, nur endliche Werte, Punkte auf das angefragte Zeitfenster begrenzt und auf höchstens 360 ausgedünnt

Die Schrittweite einer Abfrage ist `max(60 s, Zeitfenster / 180)`.

## Standardsatz der Provider

Provider-Ergebnisse werden pro Server und Zeitraum 60 Sekunden zwischengespeichert; ein Aufruf bricht nach 20 Sekunden ab.

| Diagramm                        | Hetzner               | DigitalOcean            | Vultr                              | Akamai (Linode)       | AWS, Azure            | dataforest            |
| ------------------------------- | --------------------- | ----------------------- | ---------------------------------- | --------------------- | --------------------- | --------------------- |
| CPU                             | ja                    | ja                      | nein                               | ja                    | ja                    | ja                    |
| Netzwerkverkehr                 | eingehend / ausgehend | eingehend / ausgehend   | eingehend / ausgehend (Tageswerte) | eingehend / ausgehend | eingehend / ausgehend | eingehend / ausgehend |
| Netzwerkpakete                  | eingehend / ausgehend | nein                    | nein                               | nein                  | nein                  | nein                  |
| Datenträgerdurchsatz            | lesen / schreiben     | lesen / schreiben       | nein                               | nein                  | lesen / schreiben     | lesen / schreiben     |
| Datenträgeroperationen          | lesen / schreiben     | nein                    | nein                               | gesamt                | nein                  | nein                  |
| Arbeitsspeicher (%)             | nein                  | ja (DigitalOcean-Agent) | nein                               | nein                  | nein                  | ja                    |
| Datenträgerbelegung (% von `/`) | nein                  | ja (DigitalOcean-Agent) | nein                               | nein                  | nein                  | nein                  |
| Last (1 / 5 / 15 min)           | nein                  | ja (DigitalOcean-Agent) | nein                               | nein                  | nein                  | nein                  |

Vultr meldet über seine API nur das Übertragungsvolumen pro Tag. Die Diagramme von Akamai (Linode) reichen 24 Stunden zurück.

Diagramme ohne Daten werden ausgelassen. Gibt es noch gar keine Daten, werden alle mit leeren `points` geliefert und die Konsole zeichnet sie als leere Diagramme.

### Provider-Hook

Ein Provisioning-Provider-Modul (`DYNAMIC_BILLING_PROVIDER_MODULES`) kann Folgendes implementieren:

```ts
getServerMetrics?(serverId: string, query: MetricQuery, credentials?: ProviderCredentials): Promise<MetricChart[]>;
```

`MetricQuery` enthält `range`, `from`, `to` und `stepSeconds`. Provider ohne den Hook zeigen keine Provider-Gruppe.

## Add-on-Metriken

### Modul-Add-ons

Ein `BillingAddonModule` kann `getMetrics(ctx, query)` implementieren; `ctx` ist der Lifecycle-Kontext plus `subscriptionItemId`. Der Container Manager nutzt ihn nicht: seine Diagramme pro Container bleiben im Tab Container Manager.

### Skript-Add-ons

Ein Katalog-Add-on vom Typ `script` kann unter **Administration → Add-ons** ein **Metrikskript** (`metricsScriptTemplate`, höchstens 64 KiB) haben. Konfigurationsvariablen werden wie im Bereitstellungsskript eingesetzt.

Der Job `addon-metrics-collect.coordinator` führt das Skript auf jedem aktiven, bereitgestellten und nicht gesperrten Server des Add-ons per SSH als `root` aus (30 Sekunden Timeout, höchstens 200 Add-ons pro Mandant und Lauf). Das Skript gibt ein JSON-Objekt auf stdout aus:

```json
{
  "charts": [
    {
      "key": "requests",
      "title": "Requests",
      "unit": "count",
      "series": [{ "key": "total", "label": "Total", "value": 42 }]
    }
  ]
}
```

Jeder `value` wird ein Messwert zum Erfassungszeitpunkt. Ein Exit-Code ungleich null oder eine ungültige Ausgabe speichert nichts. Werte, die älter als die Aufbewahrungsdauer sind, werden bei jedem Lauf gelöscht.

## Metriken des Node-Agents

Services mit registriertem [Node-Agent](./node-agent.md) erhalten die Quelle **Node-Agent**: CPU, Arbeitsspeicher, Belegung von `/`, Load Average und Netzwerkdurchsatz, gemeldet alle `BILLING_NODE_AGENT_METRICS_SECONDS` und `BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` Tage aufbewahrt (Standard 30). Metrik-Skripte von Skript-Add-ons laufen über den Agent, wenn er verbunden ist, sonst über SSH.

## Einstellungen

| Einstellung                              | Standard | Zweck                                         |
| ---------------------------------------- | -------- | --------------------------------------------- |
| `BILLING_ADDON_METRICS_COLLECT_INTERVAL` | `300000` | Wie oft Metrikskripte laufen                  |
| `BILLING_ADDON_METRICS_RETENTION_DAYS`   | `30`     | Aufbewahrung der Add-on-Messwerte (`1`–`365`) |

Beide stehen unter **Administration → Einstellungen → Hintergrundjobs**.

## Verwandte Dokumentation

- **[Service-Details](./service-details.md)** Tab Details und weitere Tabs
- **[Addons](./addons.md)** Implementierungstypen und Skripte
- **[Container Manager](./container-manager.md)** Verlauf der Container-Nutzung
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md)** Provider- und Add-on-Module
