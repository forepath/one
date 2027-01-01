<!-- nav: Warteschlangen -->

# Warteschlangen (Decabill)

Zeigt Administratoren, was die Hintergrundjobs, die Zeitpläne und die Dienste der Installation gerade tun. Sie sehen, ob etwas zu lange wartet, welche Jobs warum fehlgeschlagen sind und ob ein Worker oder der Scheduler fehlt.

## Zugriff

| Oberfläche    | Pfad / Regel                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Konsole       | `/queues`, im Bereich System. Nur Administratoren sehen die Seite, und nur in Mandanten mit erlaubten globalen Ansichten |
| REST          | `/admin/billing/queues`                                                                                                  |
| Zugriffstoken | `queues:read` zum Ansehen, `queues:admin` zum Starten und Wiederholen. Beide wirken nur bei Administratoren              |
| KI-Werkzeuge  | Über den MCP-Server nicht verfügbar                                                                                      |

Eine Warteschlange enthält die Jobs aller Mandanten. Deshalb stehen die Seite und ihre Routen nur Administratoren von Mandanten offen, die in `TENANTS_ALLOW_GLOBAL_VIEWS` eingetragen sind.

## Was Sie sehen

- **Warteschlangen:** Jobs je Status, die Wartezeit des ältesten Jobs und die Zahl der laufenden Worker. Öffnen Sie eine Warteschlange, um ihre Jobs zu sehen, nach Status oder Name zu filtern und einen Job zu öffnen.
- **Zeitpläne:** Intervall oder Muster, der letzte Lauf mit Ergebnis und Dauer sowie der nächste Lauf.
- **Dienste:** Status, Rolle, Version und wann sich der Dienst zuletzt gemeldet hat. Der Billing Manager mit seinen Rollen (API, Worker, Scheduler). Node-Agenten stehen in einer Zeile mit der Zahl der verbundenen Agenten.

Oben auf der Seite erscheinen zwei Warnungen: Es läuft kein Scheduler (dann startet kein Zeitplan), oder kein laufender Worker bedient eine Warteschlange (dann warten ihre Jobs).

Die Seite folgt Änderungen von selbst. Sie müssen sie nicht neu laden.

## Starten und wiederholen

- **Wiederholen** führt einen fehlgeschlagenen Job mit denselben Daten erneut aus.
- **Jetzt ausführen** startet einen Zeitplan sofort. Der nächste reguläre Lauf verschiebt sich dadurch nicht. Ein ausgeschalteter Zeitplan lässt sich nicht starten.

Wer das getan hat, steht im Job. Außerdem wird es im Aktivitätsprotokoll des Mandanten festgehalten.

## Was nicht gezeigt wird

Ein Job kann personenbezogene Daten enthalten. Die Seite zeigt deshalb nur die wenigen Felder, die der jeweilige Job dafür freigibt, etwa die ID einer Rechnung, und nie den ganzen Inhalt.

Abgeschlossene Jobs werden nach einiger Zeit gelöscht, siehe [Hintergrundjobs](../deployment/background-jobs.md).

## Status eines Dienstes

| Status           | Bedeutung                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| Online           | Er antwortet, und alles, wovon er abhängt, funktioniert                                          |
| Eingeschränkt    | Er antwortet, aber etwas, wovon er abhängt, funktioniert nicht                                   |
| Nicht erreichbar | Er hat drei Prüfungen in Folge verpasst. Die Seite zeigt seit wann und, falls bekannt, den Grund |

Dienste melden sich jede Minute, daher dauert es etwa drei Minuten, bis einer als nicht erreichbar gilt. Nach 24 Stunden ohne Antwort verschwindet er aus der Liste. [Anwendungsupdates](./application-updates.md) verwendet dieselben Angaben.

## API

| Methode | Pfad                                          | Zweck                                              |
| ------- | --------------------------------------------- | -------------------------------------------------- |
| `GET`   | `/admin/billing/queues`                       | Warteschlangen, Dienste und ob ein Scheduler läuft |
| `GET`   | `/admin/billing/queues/schedules`             | Zeitpläne mit letztem und nächstem Lauf            |
| `POST`  | `/admin/billing/queues/schedules/:name/run`   | Einen Zeitplan jetzt starten                       |
| `GET`   | `/admin/billing/queues/:queue/jobs`           | Jobs einer Warteschlange, nach Status und Name     |
| `GET`   | `/admin/billing/queues/:queue/jobs/:id`       | Ein Job mit Fehler und Notizen                     |
| `POST`  | `/admin/billing/queues/:queue/jobs/:id/retry` | Einen fehlgeschlagenen Job erneut ausführen        |

## Weitere Dokumentation

- [Hintergrundjobs](../deployment/background-jobs.md) Warteschlangen, Jobs, Einstellungen und Bull Board
- [Anwendungsupdates](./application-updates.md) Versionen der laufenden Dienste
