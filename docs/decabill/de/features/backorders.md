<!-- nav: Nachbestellungen -->

# Nachbestellungen

Stellt Abonnementanfragen zurück, wenn beim Cloud-Provider keine Kapazität verfügbar ist, und versucht sie automatisch oder auf Anforderung erneut.

## Übersicht

Bestellt ein Benutzer einen Tarif mit Bereitstellung und ist keine Kapazität verfügbar (oder schlägt die Bereitstellung bei aktivierten Nachbestellungen fehl), legt Decabill eine **Nachbestellung** an. Ein Hintergrundprozess und eine API für manuelle Wiederholungen versuchen, die Bestellung zu erfüllen, sobald wieder Kapazität vorhanden ist.

Die angeforderte Konfiguration wird als verschlüsselter Snapshot gespeichert (AES-256-GCM).

## Status von Nachbestellungen

| Status       | Beschreibung                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------- |
| `pending`    | Wartet auf einen erneuten Versuch                                                                  |
| `retrying`   | Letzter Versuch fehlgeschlagen oder Wiederholung durch den Kunden eingeplant; wird erneut versucht |
| `fulfilling` | Von einer Wiederholung übernommen, die gerade das Abonnement anlegt und bereitstellt               |
| `fulfilled`  | Erfolgreich bereitgestellt                                                                         |
| `canceled`   | Vom Benutzer oder Betreiber abgebrochen                                                            |

## Nachbestellungen anlegen

### Bei der Abonnementbestellung

Übergeben Sie `autoBackorder: true` bei `POST /subscriptions`:

- Schlägt die Verfügbarkeitsprüfung fehl, wird eine Nachbestellung angelegt, statt stillschweigend fehlzuschlagen
- Löst die Bereitstellung nach dem Anlegen der Abonnementposition einen Fehler aus, hält eine Nachbestellung den Fehler mit `providerErrors` fest

Ohne `autoBackorder` erhält der Client bei fehlender Kapazität einen Fehler.

### Beim Checkout

Der [Warenkorb-Checkout](./cart-and-checkout.md) bietet keine Option für Nachbestellungen: Tarife mit einem Servicetyp werden immer nachbestellt, wenn Kapazität oder Bestand ihrer Artikel fehlen (und die Artikel Nachbestellungen zulassen); Artikelbestellungen werden `backordered`, wenn jeder fehlende Artikel Nachbestellungen zulässt. Das Ergebnis des Checkouts meldet diese Bestandteile als `backordered`.

### Bestand von Tarifartikeln

Bei Tarifen, die Artikel versenden, wird auch der Bestand geprüft (Bestand abzüglich reservierter und angeforderter Menge muss bei jedem Artikel mindestens dem Mindestbestand entsprechen). Mit `autoBackorder` bei einem Tarif mit Servicetyp, und wenn jeder fehlende Artikel Nachbestellungen zulässt, wird die Bestellung nachbestellt; die Wiederholung prüft den Bestand erneut und erfüllt die Nachbestellung, sobald die Artikel verfügbar sind (mit der Standard-Lieferadresse des Kunden). Tarife ohne Servicetyp und Tarife mit Bestätigungspflicht werden stattdessen mit 409 abgelehnt. Tarife ohne Servicetyp stellen nichts bereit: `autoBackorder` wird für sie ignoriert (die Bestellung wird ausgeführt; das Bestellformular der Konsole blendet die Option aus).

### Artikelbestellungen

Artikelbestellungen aus dem Shop haben einen eigenen Nachbestellstatus (`backordered` an der Bestellung, kein Eintrag in `billing_backorders`): Der Job `article-order-backorder` (`ARTICLE_ORDER_BACKORDER_INTERVAL_MS`, standardmäßig 5 Minuten) gibt sie erneut auf, die ältesten zuerst, sobald jede Position auf Lager ist. Die Konsole listet beide Arten unter **Bestellungen → Rückstände** auf. Siehe [Shop und Bestellungen](./shop-and-orders.md#artikelbestellungen).

### Inhalt des Snapshots

Jede Nachbestellung speichert:

- `userId`, `serviceTypeId`, `planId`
- `requestedConfigSnapshot` (verschlüsselt)
- `providerErrors` und optional `failureReason`
- `preferredAlternatives`, wenn der Verfügbarkeitsdienst Alternativen vorschlägt
- `retryAfter` für das geplante Backoff

## Verarbeitung der Wiederholungen

Ein geplanter Job verarbeitet Nachbestellungen im Status `pending` und `retrying`:

```mermaid
sequenceDiagram
    participant Job as Job für Nachbestellungswiederholung
    participant BO as BackorderService
    participant Avail as AvailabilityService
    participant Prov as ProvisioningService
    participant DB as PostgreSQL

    Job->>DB: SELECT pending/retrying backorders
    loop Jede Nachbestellung
        Job->>BO: retry(backorderId)
        BO->>Avail: checkAvailability
        alt Verfügbar
            BO->>DB: CREATE subscription + item
            BO->>Prov: provision
            BO->>DB: UPDATE backorder fulfilled
        else Nicht verfügbar
            BO->>DB: UPDATE status retrying
        end
    end
```

Die Erfüllung durchläuft dieselben Schritte für Hostname-Reservierung, Bereitstellung und DNS-A-Eintrag wie sofortige Bestellungen. Siehe [Server-Bereitstellung](./server-provisioning.md).

**Atomare Übernahme.** Jede Wiederholung übernimmt die Nachbestellung zunächst mit einem einzigen bedingten Update (`pending` / `retrying` → `fulfilling`). Nur ein Aufrufer gewinnt; eine gleichzeitige Wiederholung (Job-Unit, Wiederholung durch Kunden oder Admins) überspringt sie, sodass eine Nachbestellung nie zwei Abonnements oder Server anlegt. Ein fehlgeschlagener Versuch (Exception) gibt die Übernahme wieder frei und setzt den vorherigen Status zurück; eine nicht verfügbare Konfiguration setzt `retrying`, eine erfolgreiche `fulfilled`. Eine Nachbestellung, deren Tarif deaktiviert wurde, bleibt offen (`retrying`, Fehlergrund „This plan is no longer available for ordering“), bis ein Admin sie erfüllt oder abbricht. Stürzt der Prozess während der Erfüllung ab, bleibt die Nachbestellung in `fulfilling`; prüfen Sie sie und das möglicherweise bereits angelegte Abonnement, bevor Sie sie manuell zurücksetzen.

## Benutzer-API

| Methode | Pfad                      | Zweck                                    |
| ------- | ------------------------- | ---------------------------------------- |
| GET     | `/backorders`             | Nachbestellungen des Benutzers auflisten |
| POST    | `/backorders/{id}/retry`  | Manuelle Wiederholung                    |
| POST    | `/backorders/{id}/cancel` | Nachbestellung abbrechen                 |

**Wiederholung durch den Kunden** (`POST /backorders/{id}/retry` auf eine eigene Nachbestellung) führt zuerst die Prüfungen einer neuen Bestellung aus (Bestellsperre durch das Mahnwesen `403`, ein gesperrter Dienst des Kunden `403`, Tarif nicht mehr aktiv `400`), setzt die Nachbestellung auf `retrying` und stellt den Wiederholungsjob (`backorder-retry.unit`, Job-ID `backorder-retry.<tenant>.<backorderId>`, gemeinsam mit dem Scheduler, sodass eine Nachbestellung nur einmal in der Queue steht) in die Queue. Die Antwort ist die Nachbestellung im Status `retrying`; der Job erfüllt sie im Hintergrund. Eine Nachbestellung, die gerade erfüllt wird, antwortet mit `409`, andere Status mit `400`.

**Wiederholung durch Admins / Manager** (beliebige Nachbestellung) erfüllt wie bisher direkt, auch bei deaktivierten Tarifen, und durchläuft dieselbe atomare Übernahme.

## Admin-API

| Methode | Pfad                                       | Scope                                 | Zweck                                                                                                            |
| ------- | ------------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| GET     | `/admin/billing/backorders`                | `subscriptions:admin`, `orders:admin` | Offene Nachbestellungen aller Kunden, älteste zuerst (`kind`, `status`, `search`, `limit`, `offset`)             |
| GET     | `/admin/billing/backorders/summary`        | `subscriptions:admin`, `orders:admin` | Anzahlen: wartende / wiederholte / fehlgeschlagene Tarif-Nachbestellungen, Artikelbestellungen in Nachbestellung |
| POST    | `/admin/billing/article-orders/{id}/retry` | `orders:admin`                        | Bestand einer Artikelbestellung in Nachbestellung sofort prüfen (statt auf den Job zu warten)                    |

Die Liste fasst Tarif-Nachbestellungen (`pending`, `retrying`, `fulfilling`, `failed`) und Artikelbestellungen in Nachbestellung (`backordered`) zusammen. Tarif-Nachbestellungen werden mit `POST /backorders/{id}/retry|cancel` wiederholt bzw. abgebrochen (für Administratoren jede Nachbestellung; fehlgeschlagene Nachbestellungen lassen sich abbrechen, aber nicht wiederholen), Artikel-Nachbestellungen werden mit `POST /admin/billing/article-orders/{id}/decline` abgelehnt.

## Kundenstandort bei der Wiederholung

Erlaubte der ursprüngliche Tarif die Auswahl des Kundenstandorts, bewahrt der verschlüsselte Snapshot die geografischen Überschreibungen. Die Wiederholung führt den Snapshot vor der Bereitstellung mit den aktuellen Standardwerten des Tarifs zusammen.

## Betriebssystem bei der Wiederholung

Der Snapshot bewahrt das `osImage` des Kunden, wenn der Tarif bei der Bestellung die Betriebssystemwahl erlaubte. Die Wiederholung wendet die **aktuellen** Regeln des Tarifs an: `osImage` wird entfernt, wenn der Tarif keine Kundenauswahl mehr erlaubt, und das Image wird neu ermittelt (Provider-Katalog ∩ erlaubte Images ∩ Kompatibilität der Bereitstellungsoption). Nachbestellungen enthalten keine Add-ons, daher schränkt die Kompatibilität von Add-ons das Image hier nicht ein. Passt kein Image mehr, schlägt die Wiederholung wie eine Bestellung mit 400 fehl. Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

## Webhooks

`backorder.created`, `backorder.fulfilled` (ergänzt die neue `subscriptionId`) und `backorder.canceled` enthalten `backorderId`, `userId`, `serviceTypeId`, `planId` und `status`; der Kunde ist der Client. Die angeforderte Konfiguration, Provider-Fehler und Fehlergründe sind nie enthalten. Siehe [Webhooks](./webhooks.md).

## Oberfläche

Die Billing Console listet Nachbestellungen unter **Bestellungen → Rückstände** auf (Tarif-Nachbestellungen und Artikelbestellungen in Nachbestellung), mit Status, Tarif bzw. Artikeln sowie Aktionen zum Wiederholen oder Abbrechen, sofern erlaubt.

Administratoren und Manager sehen die offenen Nachbestellungen aller Kunden unter **Administration → Vertrieb → Nachbestellungen**: eine Übersichtsleiste (wartende, wiederholte und fehlgeschlagene Tarif-Nachbestellungen, Artikel-Nachbestellungen), Suche und Filter (Art, Status) sowie pro Zeile _Jetzt erneut versuchen_ und _Nachbestellung stornieren_ (Tarif) bzw. _Jetzt erneut versuchen_ und _Bestellung ablehnen_ (Artikelbestellung), auch als Massenwiederholung. Der Eintrag für fehlgeschlagene Nachbestellungen in der Aufgabenzentrale verlinkt dorthin.

## Weiterführende Dokumentation

- **[Abonnements](./subscriptions.md)**: Bestellablauf und `autoBackorder`
- **[Servicetypen und Tarife](./service-types-and-plans.md)**: Endpunkte zur Verfügbarkeit
- **[Server-Bereitstellung](./server-provisioning.md)**: Bereitstellung bei Erfüllung
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)**: Schemas für Nachbestellungen

---

_Nachbestellungen verhindern verlorene Bestellungen bei Kapazitätsengpässen des Providers und automatisieren die Erfüllung, sobald wieder Ressourcen verfügbar sind._
