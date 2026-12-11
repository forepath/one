<!-- nav: Mandantenfähigkeit -->

# Mandantenfähigkeit

mandantenbezogene Abrechnungsdaten in einer gemeinsam genutzten Billing-Manager-Installation. Betreiber legen die erlaubten Mandanten fest; Clients wählen den aktiven Mandanten pro Request.

## Übersicht

Decabill trennt Benutzer, Abonnements, Rechnungen, Servicetypen und Tarife pro Mandant. Dieselbe E-Mail-Adresse kann in verschiedenen Mandanten als getrennte Benutzerdatensätze existieren.

Vergebene **Rechnungs-**, **Abonnement-**, **Kunden-** und **DATEV-Debitorennummern** werden standardmäßig mandantenübergreifend gemeinsam genutzt (`TENANTS_SHARED_NUMBERS`). Setzen Sie `TENANTS_SHARED_NUMBERS=false` für Nummernpools pro Mandant. Siehe [Nummernkreise](./numbering.md).

Die Mandantentrennung greift bei:

- der HTTP-REST-API über den Header `X-Tenant`
- dem Dashboard-Status per Socket.IO über `extraHeaders` im Handshake oder `auth.tenantId`
- dem Projekt-Board per Socket.IO nach denselben Handshake-Regeln im Namespace **`socket/projects`** Hintergrund-Jobs, die alle konfigurierten Mandanten durchlaufen
- der Verarbeitung von Stripe-Webhooks, die den Mandanten aus den Metadaten der Checkout-Session ermittelt

## Mandantenauswahl

### HTTP-Requests

Clients senden optional den Header:

```http
X-Tenant: one
```

Fehlt er, verwendet der Server `default`, es sei denn, `TENANTS_ALLOW_DEFAULT=false` ist gesetzt; dann werden fehlende, leere oder `default`-Werte mit 400 abgelehnt.

Die Billing Console liest `billing.tenantId` aus der Laufzeitkonfiguration und hängt `X-Tenant` an jeden API-Aufruf an.

### Erlaubte Mandanten

Die Umgebungsvariable `TENANTS` legt die Erlaubnisliste fest:

```bash
TENANTS=default,one,two
```

Regeln:

- `default` gehört zur Erlaubnisliste, es sei denn, `TENANTS_ALLOW_DEFAULT=false` ist gesetzt
- Ist `TENANTS_ALLOW_DEFAULT` nicht gesetzt oder nicht `false`, ist `default` auch dann erlaubt, wenn es nicht in `TENANTS` steht
- Ist `TENANTS` nicht gesetzt oder leer und `default` erlaubt, ist nur `default` erlaubt
- Bei `TENANTS_ALLOW_DEFAULT=false` werden fehlende, leere oder explizit auf `default` gesetzte **`X-Tenant`**-Werte abgelehnt (400)
- Ungültige Mandanten-IDs liefern 400 Bad Request

Beispiel ohne den Standardmandanten:

```bash
TENANTS=one,two
TENANTS_ALLOW_DEFAULT=false
```

### Frontend-URLs pro Mandant

Die Weiterleitungen nach erfolgreichem oder abgebrochenem Stripe Checkout verwenden mandantenspezifische Basis-URLs der Billing Console:

| Variable               | Zweck                                                |
| ---------------------- | ---------------------------------------------------- |
| `BILLING_FRONTEND_URL` | Basis-URL für den Mandanten `default`                |
| `TENANT_FRONTEND_URLS` | Kommagetrennte Paare der Form `tenantId=https://...` |

Beispiel:

```bash
BILLING_FRONTEND_URL=https://billing.example.com
TENANT_FRONTEND_URLS=one=https://one.billing.example.com,two=https://two.billing.example.com
```

## Datentrennung

Jeder Mandant hat eigene, unabhängige:

- Benutzerkonten (dieselbe E-Mail in mehreren Mandanten erlaubt)
- Abrechnungsprofile von Kunden
- Abonnements und Abonnementpositionen
- Rechnungen und offene Posten
- Servicetypen und Tarife
- CloudInit-Konfigurationsvorlagen
- Nachbestellungen
- Projekte (zugeordnet über die `tenant_id` des zugewiesenen Benutzers; Kunden sehen nur ihre zugewiesenen Projekte)

Admin- und Benutzerrouten filtern nach dem Mandanten des Requests. Interaktive Authentifizierung (oidc, saml oder users) verlangt zusätzlich, dass die `tenant_id` des angemeldeten Benutzers mit dem Mandanten des Requests übereinstimmt.

### Globale Admin-Ansichten (`TENANTS_ALLOW_GLOBAL_VIEWS`)

Kommagetrennte Mandanten-IDs, die **mandantenübergreifende Admin-Ansichten** nutzen dürfen:

- Zugriff auf den vereinheitlichten DATEV-Export (erfordert zusätzlich `BILLING_DATEV_UNIFIED_EXPORT_ENABLED`)
- Mandantenumschalter für DATEV und Datei-Explorer (Chip im Seitenkopf) sowie die vereinheitlichte Zusammenführung
- [Admin-Übersicht](./admin-overview.md): die Kennzahlen eines anderen Mandanten oder aller Mandanten mit zusammengefassten Zahlen und einem Vergleich pro Mandant
- [Fahrzeuge und Fahrtenbuch](./vehicles.md#mandanten): den Fuhrpark eines anderen Mandanten lesen und schreiben (Schreibvorgänge laufen im Kontext dieses Mandanten) oder eine schreibgeschützte Zusammenfassung aller Mandanten (Listen, Übersicht, Statistiken mit Aufschlüsselung pro Mandant)
- Einstellungen: die Überschreibungen für alle Mandanten und die Einstellungen jedes konfigurierten Mandanten (Mandantenumschalter im Seitenkopf; siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#einstellungen-in-der-console-überschreiben)). Andere Admins verwalten nur die Mandanteneinstellungen ihres eigenen Mandanten.

Standard, wenn nicht gesetzt: `default`. Betreiber behalten ihr `X-Tenant` der Console als Heimatmandant; ausgewählte Tabs senden `viewTenantId` (bzw. ein Feld im DATEV-Body), das die API nur akzeptiert, wenn der Heimatmandant auf der Erlaubnisliste steht.

## API-Schlüssel-Authentifizierung und Mandantenbereich

Bei `AUTHENTICATION_METHOD=api-key` (oder wenn api-key aus `STATIC_API_KEY` abgeleitet wird):

### Mit gesetztem `STATIC_API_KEY_TENANT_ID`

Requests mit API-Schlüssel werden nur akzeptiert, wenn `X-Tenant` mit der konfigurierten Mandanten-ID übereinstimmt. Bei Abweichung folgt 403 Forbidden.

```bash
STATIC_API_KEY_TENANT_ID=one
```

### Ohne gesetztes `STATIC_API_KEY_TENANT_ID`

Ein gültiger `STATIC_API_KEY` gewährt Admin-Zugriff auf **jeden** in `TENANTS` aufgeführten Mandanten, ausgewählt pro Request über `X-Tenant`. Das ist für eine einzelne gemeinsame Automatisierungs-Zugangsberechtigung so gewollt.

**Akzeptiertes Risiko [DR-002](../security/accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt):** Wer den API-Schlüssel der Installation besitzt, kann durch Ändern von `X-Tenant` alle konfigurierten Mandanten lesen und verändern.

**Gegenmaßnahmen:** Setzen Sie `STATIC_API_KEY_TENANT_ID`, wenn eine Automatisierung nur einen Mandanten ansprechen darf

- Bevorzugen Sie für die Billing Console in mandantenfähigen Produktivumgebungen die Authentifizierung über oidc, saml oder users
- Rotieren und schützen Sie `STATIC_API_KEY` als besonders schützenswertes Secret
- Der Dashboard-Status per WebSocket wird nicht an API-Schlüssel-Clients gestreamt
- Das Projekt-Board per WebSocket wird nicht an API-Schlüssel-Clients gestreamt

Interaktive Sitzungen über oidc, saml und users erzwingen unabhängig davon immer die `tenant_id` des Benutzers.

## Öffentlicher Katalog

`GET /public/service-plan-offerings` erfordert keine Authentifizierung. Der Mandant wird über `X-Tenant` gewählt (Standard: `default`). Beschränken Sie die Sichtbarkeit bei öffentlich erreichbaren Installationen über `TENANTS`.

## Hintergrund-Jobs

Scheduler durchlaufen alle konfigurierten Mandanten:

- Rechnungserzeugung für offene Posten am Abrechnungstag jedes Benutzers
- Aktualisierung von Abonnementpositionen (SSH docker compose pull)
- Verarbeitung erneuter Versuche bei Nachbestellungen
- Weitere mandantenbezogene Wartungsaufgaben

Stripe-Webhooks ermitteln den Mandanten aus den Metadaten der Checkout-Session, um den Zahlungsstatus auf die Rechnung des richtigen Mandanten anzuwenden.

## Ablauf der Mandantentrennung

```mermaid
sequenceDiagram
    participant Client
    participant API as Billing Manager
    participant DB as PostgreSQL

    Client->>API: "Request mit X-Tenant: one"
    API->>API: Mandant gegen die TENANTS-Erlaubnisliste prüfen
    alt "Interaktive Authentifizierung (oidc / saml / users)"
        API->>DB: Benutzer per ID laden
        API->>API: user.tenant_id muss X-Tenant entsprechen
    else API-Schlüssel-Authentifizierung
        alt STATIC_API_KEY_TENANT_ID gesetzt
            API->>API: X-Tenant muss STATIC_API_KEY_TENANT_ID entsprechen
        else STATIC_API_KEY_TENANT_ID nicht gesetzt
            API->>API: "Admin-Zugriff auf den angefragten Mandanten (DR-002)"
        end
    end
    API->>DB: Auf den Mandanten beschränkte Abfrage
    API-->>Client: Antwort
```

## Konfiguration im Überblick

| Variable                   | Erforderlich | Beschreibung                                                                                                       |
| -------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `TENANTS`                  | Nein         | Kommagetrennte erlaubte Mandanten-IDs                                                                              |
| `TENANTS_ALLOW_DEFAULT`    | Nein         | Bei `false` wird `default` ausgeschlossen, und fehlende, leere oder `default`-Werte in `X-Tenant` werden abgelehnt |
| `STATIC_API_KEY_TENANT_ID` | Nein         | Bindet die API-Schlüssel-Authentifizierung an einen Mandanten                                                      |
| `BILLING_FRONTEND_URL`     | Nein         | Frontend-Basis-URL des Standardmandanten für Stripe-Weiterleitungen                                                |
| `TENANT_FRONTEND_URLS`     | Nein         | Frontend-URLs pro Mandant für Stripe-Weiterleitungen                                                               |

## Weiterführende Dokumentation

- **[Authentifizierung](./authentication.md)** Authentifizierungsmethoden und Verhalten von API-Schlüsseln
- **[Abrechnungsverwaltung](./billing-administration.md)** Admin-Routen und Mandantenbereich
- **[Sicherheit (akzeptierte Risiken)](../security/accepted-risks.md)** **DR-002** Geltungsbereich des API-Schlüssels bei mehreren Mandanten
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)** Vollständige Variablenreferenz
- **[Zahlungsabwicklung](./payment-processing.md)** mandantenabhängige Stripe-Weiterleitungen

---

_Die Dokumentation der HTTP-Header finden Sie in der [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)._
