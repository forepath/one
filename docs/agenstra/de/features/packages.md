<!-- nav: Pakete -->

# Pakete (Agenstra)

Agenstra lässt sich mit Paketen erweitern, die ein Betreiber neben der Anwendung installiert, zum Beispiel für einen weiteren Cloud-Anbieter. Jedes Paket wird geprüft, bevor es läuft. Die Seite Pakete zeigt Administratoren, was installiert ist, wer es signiert hat und welche Pakete auf eine Entscheidung warten.

## Zugriff

| Oberfläche     | Pfad / Regel                                                         |
| -------------- | -------------------------------------------------------------------- |
| Konsole        | `/packages`, im Bereich System. Nur Administratoren sehen sie        |
| REST           | `/admin/packages`                                                    |
| Zugriffstokens | Nicht möglich. Nur eine angemeldete Person kann ein Paket bestätigen |
| KI-Werkzeuge   | Nicht über den MCP-Server verfügbar                                  |

## Was ein Paket hinzufügen kann

- Cloud-Anbieter für neue Server
- CI/CD-Pipelines für [Deployments](./deployment.md)
- Importe von Tickets und Wissen
- Agent-Typen und Chat-Filter, im Agent-Manager
- Seiten der Konsole

## Ein Paket installieren

1. Legen Sie das Paket unter dem Ordner aus `DYNAMIC_PROVIDER_PLUGIN_PATH` ab, oder lassen Sie es beim Start mit `DYNAMIC_PROVIDER_PLUGIN_INSTALL` installieren. Seine Installationsskripte werden nicht ausgeführt.
2. Tragen Sie es in `AGENSTRA_CONTRIBUTORS` ein, mit seinem npm-Namen oder als `file:<Ordner>`. Trennen Sie mehrere Pakete durch Kommas.
3. Starten Sie alle Prozesse des Agent Controllers neu.

Pakete mit KI-Assistenten oder Chat-Filtern gehören zum Agent Manager. Setzen Sie dort dieselben Variablen und starten Sie ihn neu. Er hat keine Seite für Pakete: Ein Paket ohne vertrauenswürdige Signatur braucht seine Prüfsumme in `AGENSTRA_CONTRIBUTORS_CONFIRMED`.

Die Namen der Pakete beginnen mit `@agenstra/` oder `@forepath/`.

## Prüfung vor dem Start

| Status                   | Signiert mit                                                           | Geladen                               |
| ------------------------ | ---------------------------------------------------------------------- | ------------------------------------- |
| Offiziell                | Unserem Schlüssel, der in der Anwendung enthalten ist                  | Ja, mit der Kennzeichnung „Offiziell“ |
| Vom Betreiber vertraut   | Einem Schlüssel aus `CONTRIBUTOR_TRUSTED_KEYS`                         | Ja, ohne Kennzeichnung                |
| Unbekannt oder verändert | Keinem oder einem unbekannten Schlüssel, oder die Dateien passen nicht | Erst nach einer Bestätigung           |

Ein Paket läuft innerhalb der Anwendung. Es kann alle Daten lesen und ändern, und die Zugriffsprüfungen schränken es nicht ein. Eine Signatur beweist, wer ein Paket erstellt hat, nicht dass es fehlerfrei ist. Lassen Sie nur Pakete von Herausgebern zu, denen Sie vertrauen.

Ein Paket mit einem Problem hält die Anwendung nie auf. Es wird ausgelassen, und die Seite und das Protokoll nennen den Grund.

## Ein Paket bestätigen

Öffnen Sie das Menü des Pakets und wählen Sie **Bestätigen**. Der Dialog nennt die Signatur, jede Adresse, die das Paket ohne Anmeldung öffnet, und die Prüfsumme. Nachdem Sie das Paket zugelassen haben, wird es mit dem nächsten Neustart geladen.

- Die Bestätigung gilt für genau diese Dateien. Eine neue Version oder eine geänderte Datei fragt erneut.
- Im Protokoll steht, wer welches Paket wann bestätigt hat.
- Für automatische Installationen tragen Sie die Prüfsumme in `AGENSTRA_CONTRIBUTORS_CONFIRMED` ein. Das Protokoll zeigt sie, wenn ein Paket wartet.

## Seiten von Paketen

Ein Paket kann der Konsole Seiten hinzufügen. Dafür muss in der Konsole nichts installiert werden. Ihr Server holt die Dateien vom Agent Controller, prüft sie gegen die signierte Liste und liefert sie unter seiner eigenen Adresse aus. Neue Seiten erscheinen innerhalb einer Minute nach dem Neustart des Agent Controllers, sobald der Browser die Konsole neu lädt.

Seiten, die für eine andere Version der Konsole gebaut wurden, werden ausgelassen. Die Seite Pakete weist darauf hin, und alles andere funktioniert weiter.

Die Adresse des Agent Controllers kommt aus `console.urls.restApi` in der Laufzeitkonfiguration. Erreicht der Server der Konsole ihn unter einer anderen Adresse, setzen Sie `CONSOLE_PARTS_API_URL`, zum Beispiel `http://agent-controller:3100/api`.

## Daten eines entfernten Pakets löschen

Wird ein Paket aus der Konfiguration entfernt, bleiben seine Daten in der Datenbank. So geht nichts verloren, wenn es später zurückkommt. Wer die Installation betreibt, kann die Daten endgültig löschen. Lassen Sie sich zuerst anzeigen, was vorhanden ist:

```bash
docker exec <Container des Agent-Controllers> node main.js removed-contributors
```

Die Liste nennt jedes entfernte Paket mit seinen Tabellen und der Anzahl der Zeilen. Legen Sie eine Sicherung der Datenbank an, und löschen Sie dann die Daten eines Pakets über seinen Schlüssel:

```bash
docker exec <Container des Agent-Controllers> node main.js removed-contributors <key> --delete
```

Die Agent-Manager haben eigene Datenbanken. Führen Sie den Befehl auch dort aus, wenn das Paket dort verwendet wurde:

```bash
docker exec <Container des Agent-Managers> bash -c '. "$NVM_DIR/nvm.sh" && node main.js removed-contributors'
```

Der Befehl rührt Daten installierter Pakete und der Anwendung selbst nie an. Verweist noch eine fremde Tabelle auf diese Daten, wird nichts gelöscht, und der Befehl nennt den Grund.

## Variablen

| Variable                          | Bedeutung                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------ |
| `AGENSTRA_CONTRIBUTORS`           | Pakete, die geladen werden, durch Kommas getrennt                                                |
| `AGENSTRA_CONTRIBUTORS_CONFIRMED` | Prüfsummen (SHA-256) von Paketen ohne vertrauenswürdige Signatur, die laufen dürfen              |
| `CONTRIBUTOR_TRUSTED_KEYS`        | Öffentliche Schlüssel (PEM, hintereinander) von Herausgebern, deren Pakete ohne Rückfrage laufen |
| `CONSOLE_PARTS_API_URL`           | Nur Konsole: Adresse des Agent Controllers für den Server der Konsole                            |

## Pakete in den älteren Variablen

Pakete in den `DYNAMIC_*`-Variablen laufen weiter, siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md). Auch sie werden geprüft, und die Seite zeigt eine Warnung, bis jemand sie bestätigt.

Wie man ein Paket schreibt, steht unter [Pakete entwickeln](./building-packages.md).
