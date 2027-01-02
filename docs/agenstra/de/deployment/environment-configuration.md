<!-- nav: Umgebungskonfiguration -->

# Umgebungskonfiguration

Vollständige Referenz aller Umgebungsvariablen, die Agenstra verwendet.

## Überschreibungen über die Konsoleneinstellungen

Die meisten der unten aufgeführten Einstellungen des Agent Controllers (alles außer Infrastruktur, Kryptografie, Authentifizierung, CORS / Rate Limits, SSRF-Schutz für Client-Endpoints, Embedding-Modell / -Dimensionen und dynamischen Plugins) können Sie im Admin-Modus der Agent Console unter **Einstellungen** (`/system-settings`) überschreiben. Eine Seitenleiste gruppiert sie nach Kategorie; jede Zeile zeigt, ob der Wert aus einer Überschreibung, der Umgebung oder dem eingebauten Standard stammt, und bietet **Speichern** und **Auf Standard zurücksetzen**.

Eine Überschreibung hat Vorrang vor der Umgebungsvariable. Beim Zurücksetzen wird die Überschreibung entfernt, sodass wieder die Umgebungsvariable gilt; die Umgebung selbst wird nie verändert. Mit **Neustart erforderlich** gekennzeichnete Einstellungen (Scheduler-Intervalle, beim Start gelesene Werte) wirken erst nach einem Neustart der Controller-Prozesse. Andere Prozesse (API, Scheduler, Worker) übernehmen Änderungen innerhalb von `SETTINGS_OVERRIDES_REFRESH_INTERVAL_MS` (Standard `30000`). API: `GET/PUT/DELETE /api/admin/settings[/:settingKey]` (Admins, Scope `clients:admin`). Die Werte werden in `controller_settings_overrides` gespeichert und mit `ENCRYPTION_KEY` verschlüsselt (AES-256-GCM); geheime Einstellungen können nur geschrieben werden.

Ändert jemand anderes denselben Wert, während Sie ihn bearbeiten, wird nichts überschrieben: Die Konsole zeigt beide Werte, und Sie entscheiden, welcher bleibt. Änderungen anderer erscheinen von selbst auf der geöffneten Seite, Ihre nicht gespeicherte Eingabe bleibt erhalten. Aufrufer der API können das Feld `version` einer Einstellung im Header `X-Entry-Version` mitsenden; hat sich die Einstellung seitdem geändert, ist die Antwort `409` mit dem Code `ENTRY_CHANGED`.

## Backend Agent Controller

### Anwendungskonfiguration

- `PORT` - Port für HTTP-API / Socket.IO / VNC (Standard: `3100`). Die Socket.IO-Namespaces und `/socket/vnc` teilen sich diesen Port; Engine.IO-Pfad `/socket.io/`; REST `/api/`.
- `WEBSOCKET_NAMESPACE` - Namespace des Clients-Gateways (Standard: `socket/clients`)
- `TICKETS_WEBSOCKET_NAMESPACE` - Namespace des Ticket-Boards (Standard: `socket/tickets`)
- `KNOWLEDGE_WEBSOCKET_NAMESPACE` - Namespace des Wissens-Boards (Standard: `socket/pages`)
- `STATUS_WEBSOCKET_NAMESPACE` - Namespace der Statusbenachrichtigungen (Standard: `socket/status`)
- `ACTION_CENTER_WEBSOCKET_NAMESPACE` - Namespace der Aufgabenzentrale (Standard: `socket/action-center`); Zeitsteuerung siehe unten
- `STATUS_PROVISIONING_POLL_INTERVAL_MS` - Schnelles Poll-Intervall von `socket/status`, solange Umgebungen angelegt / aktualisiert werden (Standard: `3000`, begrenzt auf 1000–30000)
- `WEBSOCKET_CORS_ORIGIN` - CORS-Origins für Socket.IO (kommagetrennt). Fällt auf `CORS_ORIGIN` zurück, ohne Wert auf `*`.
- `NODE_ENV` - Umgebungsmodus (`development` oder `production`; die Container-Images setzen `production`, die lokalen Compose-Dateien überschreiben dies mit `${NODE_ENV:-development}`). Sicherheitslockerungen (Entwicklungsschlüssel für die Verschlüsselung, private / Plain-HTTP-Webhook-Ziele, Standardbenutzer für Bull Board, deaktiviertes Rate Limiting, offene Origin-Prüfungen, OIDC-Provider über Plain HTTP, SMTP ohne STARTTLS) gelten **nur**, wenn `NODE_ENV` ausdrücklich `development` oder `test` ist; ein nicht gesetzter oder unbekannter Wert gilt als Produktion.
- **Migration:** `WEBSOCKET_PORT` entfällt. Betreiber müssen bestehende Stacks neu provisionieren, damit nginx `/api/`, `/socket/` und `/socket.io/` an einen einzigen `PORT` weiterleitet.

### Aufgabenzentrale

Live-Aufgaben für Admins und Manager (siehe [Aufgabenzentrale](../features/action-center.md)). Die Intervalle werden auf ihre Wertebereiche begrenzt.

| Variable                                       | Beschreibung                                                                                      | Standard |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------- |
| `ACTION_CENTER_RECOMPUTE_DEBOUNCE_MS`          | Verzögerung (0–10000 ms) zwischen einer Änderung und der Neuberechnung (fasst Häufungen zusammen) | `400`    |
| `ACTION_CENTER_REVISION_POLL_INTERVAL_MS`      | Wie oft API-Prozesse in Valkey nach Änderungen anderer Prozesse sehen (500–60000)                 | `2000`   |
| `ACTION_CENTER_REFRESH_INTERVAL_MS`            | Vollständige Neuberechnung der beobachteten Bereiche für zeitabhängige Aufgaben (10000–3600000)   | `60000`  |
| `ACTION_CENTER_SESSION_REVALIDATE_INTERVAL_MS` | Erneute Validierung verbundener Sitzungen (10000–600000)                                          | `60000`  |

### In-App-Benachrichtigungen

Ereignisse des Servers in der Benachrichtigungszentrale (siehe [Benachrichtigungen](../features/notifications.md)) werden pro Empfänger gespeichert.

| Variable                             | Beschreibung                                                                              | Standard               |
| ------------------------------------ | ----------------------------------------------------------------------------------------- | ---------------------- |
| `NOTIFICATIONS_WEBSOCKET_NAMESPACE`  | Socket.IO-Namespace der In-App-Benachrichtigungen                                         | `socket/notifications` |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | Tage, die eine gespeicherte Benachrichtigung erhalten bleibt (Bereinigung alle 6 Stunden) | `30`                   |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | Gespeicherte Benachrichtigungen pro Benutzer; ältere entfallen                            | `500`                  |

### Datenbankkonfiguration

- `DB_HOST` - Datenbank-Host (Standard: `localhost`)
- `DB_PORT` - Datenbank-Port (Standard: `5432`)
- `DB_USERNAME` - Benutzername der Datenbank (Standard: `postgres`)
- `DB_PASSWORD` - Passwort der Datenbank (Standard: `postgres`)
- `DB_DATABASE` - Name der Datenbank (Standard: `postgres`)

### Authentifizierung

- `AUTHENTICATION_METHOD` - Ausdrückliche Wahl: `api-key`, `mtls`, `users`, `oidc` oder `saml`. Ist sie nicht gesetzt, wird sie aus `STATIC_API_KEY` abgeleitet (api-key, falls gesetzt, sonst oidc; `mtls` wird nie abgeleitet). Jeder andere Wert (einschließlich des entfernten `keycloak`) führt beim Start zu einem Fehler.

**Option 1: Authentifizierung per API-Schlüssel** (`AUTHENTICATION_METHOD=api-key`)

- `STATIC_API_KEY` - Statischer API-Schlüssel für die Authentifizierung (Pflicht)

**Option 1b: Authentifizierung per mTLS / Client-Zertifikat** (`AUTHENTICATION_METHOD=mtls`, Controller und Agent-Manager; voller Zugriff wie mit dem API-Schlüssel; siehe [Authentifizierung](../features/authentication.md#mtls-authentifizierung-client-zertifikat))

- `MTLS_CA_CERT` / `MTLS_CA_CERT_FILE` - PEM-Bundle der CA(s), die API-Client-Zertifikate ausstellen (Pflicht; ohne startet die Anwendung nicht)
- `MTLS_ALLOWED_FINGERPRINTS` - Optionale kommagetrennte SHA-256-Fingerabdrücke, die sich authentifizieren dürfen
- `MTLS_ALLOWED_SUBJECTS` - Optionale kommagetrennte Common Names von Subjects, die sich authentifizieren dürfen (ist eine der Erlaubnislisten gesetzt, muss ein Zertifikat zu einer davon passen)
- `MTLS_REVOKED_FINGERPRINTS` - Optionale kommagetrennte SHA-256-Fingerabdrücke, die immer abgelehnt werden
- `MTLS_ASSERTION_MAX_LIFETIME` - Maximale Lebensdauer einer Zertifikats-Assertion in Sekunden (Standard `300`, max. `3600`)
- `MTLS_ASSERTION_AUDIENCE` - Optionales verpflichtendes `aud` der Zertifikats-Assertions
- `MTLS_SERVER_CERT` / `MTLS_SERVER_CERT_FILE`, `MTLS_SERVER_KEY` / `MTLS_SERVER_KEY_FILE` - Optional: HTTPS ausliefern und im TLS-Handshake Client-Zertifikate anfordern (sonst Plain HTTP hinter einem Proxy, der TLS terminiert; Clients senden Zertifikats-Assertions). Der Health Check des Images wechselt automatisch auf HTTPS

**Option 2: OIDC-Authentifizierung** (`AUTHENTICATION_METHOD=oidc`)

- `OIDC_ISSUER` - Issuer des OpenID-Providers (Pflicht; exakte Übereinstimmung mit `iss`, Discovery unter `<issuer>/.well-known/openid-configuration`)
- `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` - Vertraulicher Client der API für die Token-Introspektion (Pflicht bei `ONLINE`)
- `OIDC_TOKEN_VALIDATION` - `ONLINE` (Standard: Signatur + Introspektion nach RFC 7662) oder `OFFLINE` (nur JWKS-Signatur und Claims)
- `OIDC_AUDIENCE` - Optionale kommagetrennte Audiences; das `aud` des Tokens muss eine davon enthalten
- `OIDC_AUTHORIZED_PARTIES` - Optionale kommagetrennte Erlaubnisliste für `azp` (Client-IDs)
- `OIDC_DISCOVERY_URL` - Optionale Überschreibung der Discovery-URL (der Issuer muss trotzdem übereinstimmen)
- `OIDC_ALLOWED_ALGORITHMS` - Optional; nur asymmetrische Algorithmen (Standard RS/PS/ES 256–512)
- `OIDC_EMAIL_CLAIM` - Claim, der als E-Mail-Adresse des Kontos dient (Standard: `email`)
- `OIDC_CLOCK_TOLERANCE_SECONDS` - Erlaubte Uhrabweichung (Standard: `0`)
- `OIDC_ALLOW_INSECURE_HTTP` - Erlaubt http-URLs des Providers in der Produktion (Standard: `false`)
- `OIDC_ALLOW_UNRESTRICTED_AUDIENCE` - Erlaubt den Betrieb ohne `OIDC_AUDIENCE` / `OIDC_AUTHORIZED_PARTIES` in der Produktion (Standard: `false`)
- `OIDC_TRUSTED_CLIENT_ISSUERS` - Kommagetrennte zusätzliche Issuer, die OIDC-Zugangsdaten pro Client ohne die SSRF-Richtlinie für Client-Endpoints verwenden dürfen (z. B. ein internes `http://keycloak:8080/realms/x`); der `OIDC_ISSUER` des Controllers gilt immer als vertrauenswürdig
- `TRUST_PROXY` - Express `trust proxy` (Opt-in): Anzahl der Proxy-Hops (z. B. `1`) oder `loopback` / Adressliste. Aktivieren Sie dies nur, wenn die API ausschließlich über den Proxy erreichbar ist, damit Rate Limits nach den echten Client-Adressen greifen. Bevorzugen Sie adressbasierte Werte (`uniquelocal` oder das Proxy-/Docker-Subnetz) gegenüber Hop-Anzahlen, wenn der API-Port zusätzlich direkt veröffentlicht ist.
- `EXTERNAL_AUTH_AUTO_PROVISION_TENANTS` - Mandanten, in denen unbekannte OIDC- / SAML-Identitäten bei der ersten Anmeldung ein Konto erhalten (Standard: alle; kommagetrennte Liste oder `none`)
- `OIDC_TRUST_EMAIL` / `SAML_TRUST_EMAIL` - Vertraut E-Mail-Adressen, die der IdP nicht als verifiziert kennzeichnet (Standard: `false`; nicht vertrauenswürdige E-Mail-Adressen werden weder verknüpft noch gespeichert)
- `JWT_SECRET` - Signiert die von der App ausgestellten PAT- / App-Access-JWTs (auf dem Controller Pflicht)

**Option 2b: SAML-Authentifizierung** (`AUTHENTICATION_METHOD=saml`)

- `SAML_IDP_SSO_URL` - Single-Sign-on-URL des IdP, HTTP-Redirect-Binding (Pflicht)
- `SAML_IDP_CERT` - Signaturzertifikat(e) des IdP, PEM oder reines Base64 (Pflicht)
- `SAML_IDP_ISSUER` - Erwartete Entity-ID des IdP (empfohlen)
- `SAML_SP_ENTITY_ID` - Entity-ID des SP / erforderliche Audience (Standard: Origin von `SAML_SP_ACS_URL`)
- `SAML_SP_ACS_URL` - Öffentliche URL von `POST /api/auth/saml/acs` (Pflicht)
- `SAML_FRONTEND_CALLBACK_URL` - Callback-Route der Konsole, z. B. `https://console.example.com/login/saml/callback` (Pflicht)
- `SAML_NAMEID_FORMAT` - Standard `urn:oasis:names:tc:SAML:2.0:nameid-format:persistent`; `unspecified` lässt es weg; transiente NameIDs werden abgelehnt
- `SAML_EMAIL_ATTRIBUTE` - Attribut mit der E-Mail-Adresse (Standard: `email`, `mail`, `urn:oid:0.9.2342.19200300.100.1.3`, emailaddress-Claim oder eine NameID im E-Mail-Format)
- `SAML_WANT_ASSERTIONS_SIGNED` / `SAML_WANT_RESPONSE_SIGNED` - Standard `true`; dürfen nicht beide `false` sein
- `SAML_SP_PRIVATE_KEY` - Optionaler PEM-Schlüssel zum Signieren von AuthnRequests
- `SAML_SP_DECRYPTION_PRIVATE_KEY` - Optionaler PEM-Schlüssel zum Entschlüsseln verschlüsselter Assertions
- `SAML_CLOCK_SKEW_MS` - Erlaubte Uhrabweichung (Standard: `0`)
- `JWT_SECRET` - Signiert das Sitzungs-JWT, das nach dem Austausch der Assertion ausgestellt wird (Pflicht)

Abläufe und die Migration von `keycloak` beschreibt **[Authentifizierung](../features/authentication.md)**.

**Option 3: Users-Authentifizierung** (`AUTHENTICATION_METHOD=users`)

- `JWT_SECRET` - Secret zum Signieren von JWT-Token (Pflicht)
- `DISABLE_SIGNUP` - Bei `true` ist die Selbstregistrierung deaktiviert. Der Registrierungs-Endpoint antwortet mit 503 Service Unavailable. Legen Sie Benutzer für das Onboarding über die Admin-Funktion an. (Standard: `false`)
- `DISABLE_FORCE_LOGIN_2FA` - Bei `true` wird 2FA bei der Anmeldung nicht erzwungen (Benutzer können E-Mail-OTP oder eine Authenticator-App weiterhin freiwillig aktivieren). Ist der Wert nicht gesetzt/`false`, erfordert jede Anmeldung im Users-Modus ein E-Mail-OTP oder ein eingerichtetes TOTP. (Standard: `false`)
- `PRODUCT_NAME` - Anzeigename, der in Authenticator-Apps als TOTP-Issuer erscheint (otpauth-Label/-Issuer). Ohne Wert gilt `Forepath`.

**Hinweis zum Backend Agent Manager**: Der Agent-Manager unterstützt nur `api-key` und `oidc`. Im Modus `oidc` validiert er die Client-Credentials-Token des Controllers; setzen Sie `OIDC_AUTHORIZED_PARTIES` auf die Client-ID des Controllers.

### E-Mail (SMTP)

Transaktionale Identity-E-Mails über BullMQ (`email-deliver`). Siehe [E-Mail-Benachrichtigungen](../features/email-notifications.md).

- `SMTP_HOST` - Host des SMTP-Servers (für den Versand erforderlich; Compose-Standard `mailhog`)
- `SMTP_PORT` - SMTP-Port (Compose-Standard `1025`)
- `SMTP_USER` / `SMTP_PASSWORD` - Optionale SMTP-Authentifizierung. Mit Zugangsdaten muss die Verbindung auf jedem Port außer `465` (implizites TLS) per STARTTLS aufgewertet werden (`requireTLS`); Zugangsdaten werden nie im Klartext gesendet. Relays ohne Authentifizierung überspringen STARTTLS nur in Entwicklung / Test (MailHog); andernfalls wird STARTTLS verwendet, sofern der Server es anbietet.
- `EMAIL_FROM` - Absenderadresse im Envelope (Standard `noreply@localhost`)
- `EMAIL_COMPANY_NAME` - Markenname in Kopf-/Fußzeile der E-Mail (Fallback auf `BILLING_ISSUER_NAME`)
- `EMAIL_COMPANY_ADDRESS_LINE1` - Adresse in der Fußzeile (Fallback auf `BILLING_ISSUER_ADDRESS_LINE1`)
- `EMAIL_COMPANY_POSTAL_CODE` - Postleitzahl in der Fußzeile (Fallback auf `BILLING_ISSUER_POSTAL_CODE`)
- `EMAIL_COMPANY_CITY` - Ort in der Fußzeile (Fallback auf `BILLING_ISSUER_CITY`)
- `EMAIL_COMPANY_COUNTRY` - Land in der Fußzeile als ISO-2-Code (Fallback auf `BILLING_ISSUER_COUNTRY`)
- `EMAIL_COMPANY_VAT_ID` - USt-IdNr. in der Fußzeile (Fallback auf `BILLING_ISSUER_VAT_ID`)
- `EMAIL_COMPANY_EMAIL` - Kontakt-E-Mail in der Fußzeile (Fallback auf `BILLING_ISSUER_EMAIL`)

### CORS-Konfiguration

- `CORS_ORIGIN` - Erlaubte CORS-Origins (kommagetrennte Liste). Antworten an aufgeführte Origins erlauben Credentials (nötig für das `HttpOnly`-Cookie mit dem Refresh-Token); der CORS-Preflight akzeptiert `X-CSRF-Token` und `X-Session-Transport`.
  - Produktion (und jeder Betrieb ohne `NODE_ENV=development` / `test`): **Pflicht** Setzen Sie die erlaubten Origins (ohne Wert ist CORS deaktiviert)
  - Entwicklung / Test: Optional - Standardmäßig die lokalen Entwicklungsserver (`http://localhost` und `http://127.0.0.1` auf den Ports 4100-4103, 4200-4202, 4300, 4301, 4400, 4401, 4500) sowie jeder andere Loopback-Origin (Desktop-Konsolen), mit Credentials. Ein wörtliches `*` erlaubt weiterhin jeden Origin, aber ohne Credentials (Cookie-Sitzungen funktionieren dann nicht).
- `WEBSOCKET_CORS_ORIGIN` - Origin-Erlaubnisliste für Socket.IO / VNC (kommagetrennt)
  - Auflösung: `WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*` (Socket.IO). VNC verwendet dieselbe Kette ohne Standardwert `*` (in der Produktion wird blockiert, wenn beide nicht gesetzt sind).

### Rate Limiting

- `RATE_LIMIT_ENABLED` - Rate Limiting aktivieren/deaktivieren (Standard: `false` nur, wenn `NODE_ENV` gleich `development` / `test` ist, sonst `true`, auch bei nicht gesetztem `NODE_ENV`)
- `RATE_LIMIT_TTL` - Zeitfenster in Sekunden (Standard: `60`)
- `RATE_LIMIT_LIMIT` - Maximale Anzahl Requests pro Zeitfenster (Standard: `100`)

### OpenAI-kompatible API

- `OPENAI_COMPATIBLE_API_ENABLED` - `false` deaktiviert die [OpenAI-kompatible API](../features/openai-compatible-api.md) (`/api/clients/:id/agents/:agentId/openai/v1/*` antwortet nach der Authentifizierung mit 404). Standard: aktiviert
- `REMOTE_AGENT_CHAT_TIMEOUT_MS` - Maximale Wartezeit auf eine Antwort des Agenten bei serverseitigen Chat-Runden, einschließlich OpenAI-kompatibler Requests (Standard: `600000`; Roundtrips von Client-Tools starten die Wartezeit neu)
- `OPENAI_CLIENT_TOOL_RESULT_TIMEOUT_MS` - Wie lange der Agent auf das Ergebnis eines Client-Tool-Aufrufs (Function Calling) wartet, bevor der Aufruf fehlschlägt (Standard: `600000`, 10 s – 1 h)
- Fortsetzungen von Client-Tool-Runden auf einem anderen API-Replikat laufen über die Valkey- / Redis-Verbindung des Controllers (`REDIS_*`, `CACHE_CLIENT`); mit `CACHE_ENABLED=false` müssen sie das Replikat erreichen, das die Runde gestartet hat

### MCP-Server

- `MCP_ENABLED` - `false` schaltet den [MCP-Server](../features/mcp-server.md) (`/api/mcp`) für die ganze Installation aus (Standard: `true`)

### Client-Workspace-Endpoints (SSRF-Schutz)

Diese Variablen gelten für **gespeicherte Client-Workspace-URLs** (die Basis-URL des Agent-Managers, an die der Controller per Proxy weiterleitet). Wo angegeben, entspricht ihre Bedeutung den Laufzeitkonfigurations-Einstellungen **`CONFIG_*`** des Frontends.

- `CLIENT_ENDPOINT_ALLOWED_HOSTS` - Kommagetrennte Hostnamen in Kleinbuchstaben, die in Client-Endpoint-URLs erlaubt sind, oder `*` für jeden Host (Standard: außerhalb der Produktion nicht gesetzt; **in der Produktion Pflicht**: Ist die Variable bei `NODE_ENV=production` nicht gesetzt, beendet sich der Prozess beim Start).
- `CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP` - Setzen Sie `true`, um bei `NODE_ENV=production` `http:`-Client-Endpoints zu erlauben (Standard: in der Produktion nur HTTPS).
- `CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST` - Setzen Sie `true`, um private/Loopback-Hostnamen und wörtliche private IPs in Client-Endpoints zu erlauben und die **Prüfungen gegen DNS-Rebinding zu überspringen** (entspricht `CONFIG_ALLOW_INTERNAL_HOST` für `/config`; keine der beiden Seiten hat eine eigene Umgebungsvariable zum Überspringen der DNS-Prüfung). Verwenden Sie dies nur in vertrauenswürdigen Labor- oder Air-Gap-Bereitstellungen.
- `CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED` - Standardmäßig ist die Prüfung der TLS-Zertifikate für ausgehendes HTTPS zu Client-Endpoints **eingeschaltet**. Setzen Sie `false` **nur außerhalb der Produktion**, um selbstsignierte Zertifikate zu erlauben (bei `NODE_ENV=production` nicht zulässig).

### Integrations-Hosts (SSRF-Schutz)

Ausgehende Requests an von Admins konfigurierte Integrationen (CI/CD-Deployment-Verbindungen für GitHub, GitLab und Jenkins sowie Atlassian-Site-Verbindungen) erreichen nur **öffentliche** Adressen: Wörtliche private / Loopback-IPs, `localhost`, `*.local` und Hostnamen, die auf private oder Loopback-Adressen auflösen, werden vor jedem Request abgelehnt. Weiterleitungen werden nie implizit verfolgt (ein `3xx` gilt als Fehler); nur Downloads von Job-Logs bei GitHub / GitLab folgen bis zu 3 Weiterleitungen, wobei jedes Ziel erneut geprüft wird und Zugangsdaten entfallen, sobald sich der Origin ändert. Fehlerinhalte der Gegenstelle werden nur als kurze, bereinigte Provider-Meldung wiedergegeben (JSON-Felder `message` / `error`; Inhalte als reiner Text oder HTML werden verworfen).

- `INTEGRATION_ALLOWED_INTERNAL_HOSTS` - Kommagetrennte Hostnamen in Kleinbuchstaben (oder wörtliche IPs) von Integrationen, die in privaten Netzen liegen dürfen, z. B. ein selbst gehostetes Jenkins, GitLab, GitHub Enterprise oder Confluence / Jira Server; `*` erlaubt jeden Host (Standard: nicht gesetzt, nur öffentliche Adressen).

### Server-Bereitstellung

- `HETZNER_API_TOKEN` - API-Token für Hetzner (für die Server-Bereitstellung)
- `DIGITALOCEAN_API_TOKEN` - API-Token für DigitalOcean (für die Server-Bereitstellung)
- `VULTR_API_KEY` - API-Schlüssel für Vultr (für die Server-Bereitstellung)
- `LINODE_API_TOKEN` - API-Token für Akamai (Linode) (für die Server-Bereitstellung)
- `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY` - AWS-Zugriffsschlüssel (für die Server-Bereitstellung)
- `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID` - App-Registrierung und Abonnement in Azure (für die Server-Bereitstellung)
- `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID` - API-Token und Projekt des dataforest-Teams (für die Server-Bereitstellung)

Ein Provider wird nur angeboten, solange alle seine Werte gesetzt sind. Nötige Berechtigungen: siehe [Server-Bereitstellung](../features/server-provisioning.md#unterstützte-provider).

- `ENCRYPTION_KEY` - Schlüssel zum Verschlüsseln sensibler Daten (Atlassian-Token, Authentifizierungs-/Signatur-Secrets von Webhooks), Base64-kodierte 32 Byte. **Pflicht**, außer wenn `NODE_ENV` gleich `development` / `test` ist (andernfalls beendet sich der Prozess beim Start; nur Entwicklung / Test greifen auf einen festen Entwicklungsschlüssel zurück). Ein gespeicherter Wert, der sich nicht entschlüsseln lässt (falscher Schlüssel), lässt den Lesevorgang jetzt fehlschlagen, statt als leer gelesen zu werden; ein falscher Schlüssel kann daher verschlüsselte JSON-Einstellungen beim nächsten Speichern nicht mehr löschen.

### Atlassian-Import (extern)

Diese Variablen steuern den Scheduler und den Provider für den Import aus **Atlassian Cloud** im Agent Controller. API-Token der Site-Verbindungen werden verschlüsselt gespeichert; in Umgebungen, die Verbindungen dauerhaft speichern, muss **`ENCRYPTION_KEY`** (siehe oben) gesetzt sein. Verhalten, reine Admin-HTTP-Routen und OpenAPI-Pfade beschreibt [Atlassian-Import](../features/atlassian-import.md).

- `CONTEXT_IMPORT_SCHEDULER_INTERVAL_MS` - Millisekunden zwischen den Scheduler-Durchläufen, die aktivierte Importkonfigurationen ausführen (Standard: `120000`). Mit `0` oder weniger **deaktivieren** Sie den periodischen Scheduler (ein manuelles `POST …/configs/{id}/run` funktioniert weiterhin, sofern Importe nicht unten deaktiviert sind).
- `CONTEXT_IMPORT_SCHEDULER_CONFIG_BATCH` - Maximale Anzahl aktivierter Konfigurationen, die pro Scheduler-Durchlauf verarbeitet werden (Standard: `3`).
- `CONTEXT_IMPORT_ITEM_BUDGET` - Weiche Obergrenze der verarbeiteten Import-Elemente **pro Konfiguration und Lauf** für Scheduler- und On-Demand-Läufe (Standard: `25`).
- `ATLASSIAN_IMPORT_DISABLED` - Bei `true` überspringt der Atlassian-Import-Provider die Arbeit von Importläufen (Verbindungen und Konfigurationen bleiben über die Admin-API verwaltbar).

### Aufnahme von Egress-Events

- `EGRESS_EVENTS_INGEST_INTERVAL_MS` - Millisekunden zwischen den Koordinator-Läufen, die Egress-Guard-Events von den Agent-Managern abholen (Standard: `30000`; `0` deaktiviert). Siehe [Egress-Filterung](../features/egress-filtering.md).
- `EGRESS_EVENTS_INGEST_BATCH_SIZE` - Pro Koordinator-Lauf abgefragte Workspaces (Standard: `10`).

### Container-Isolationsfähigkeiten

- `ISOLATION_CAPABILITIES_INTERVAL_MS` - Millisekunden zwischen den Koordinator-Läufen, die die Container-Isolationsfähigkeiten der Workspace-Hosts aktualisieren und `isolation.*`-Zustandswechsel veröffentlichen (Standard: `900000`; `0` deaktiviert). Siehe [Container-Isolationsstufen](../features/container-isolation.md).
- `ISOLATION_CAPABILITIES_BATCH_SIZE` - Pro Koordinator-Lauf aktualisierte Workspaces, älteste Snapshots zuerst (Standard: `25`).

### Dynamische Provider-Plugins

Optionale Laufzeiterweiterungen für Bereitstellung und Kontextimport. Auflösungsreihenfolge, Mounts nach dem Build und Export-Vertrag beschreibt [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md).

- `DYNAMIC_PROVISIONING_PROVIDERS` - Kommagetrennte zusätzliche Bereitstellungspakete (`alias=@forepath/pkg` oder `alias=file:dir`). **Kritisches** Register; setzen Sie in der Produktion `DYNAMIC_PROVIDERS_FAIL_FAST=true`, wenn diese Variable gesetzt ist.
- `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` - Kommagetrennte zusätzliche Provider-Pakete für den Kontextimport (optional).
- `DYNAMIC_PROVIDERS_FAIL_FAST` - Bei `true` bricht der Start ab, wenn ein **kritischer** dynamischer Provider nicht geladen werden kann.
- `DYNAMIC_PROVIDER_PLUGIN_PATH` - Absolutes Plugin-Stammverzeichnis für das Laden nach dem Build (standardmäßig nicht gesetzt; verwenden Sie beim Aktivieren von Plugins `/var/lib/forepath/provider-plugins` mit dem Compose-Volume).
- `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Kommagetrennte `npm install`-Ziele, die beim Container-Start in den Plugin-Pfad installiert werden.
- `AGENSTRA_CONTRIBUTORS` - Pakete, die neben der Anwendung geladen werden, durch Kommas getrennt (optional, siehe [Pakete](../features/packages.md)).
- `AGENSTRA_CONTRIBUTORS_CONFIRMED` - Prüfsummen von Paketen ohne vertrauenswürdige Signatur, die laufen dürfen.
- `CONTRIBUTOR_TRUSTED_KEYS` - Öffentliche Schlüssel (PEM) von Herausgebern, deren Pakete ohne Rückfrage laufen.

## Backend Agent Manager

### Anwendungskonfiguration

- `PORT` - Port für HTTP-API / Socket.IO / VNC (Standard: `3000`). Standard-Namespace `socket/agents`; VNC-Pfad `/socket/vnc`; Engine.IO `/socket.io/`.
- `WEBSOCKET_NAMESPACE` - Namespace des Agents-Gateways (Standard: `socket/agents`)
- `WEBSOCKET_CORS_ORIGIN` - CORS-Origins für Socket.IO (kommagetrennt). Fällt auf `CORS_ORIGIN` zurück, ohne Wert auf `*`.
- `NODE_ENV` - Umgebungsmodus (`development` oder `production`; die Container-Images setzen `production`, die lokalen Compose-Dateien überschreiben dies mit `${NODE_ENV:-development}`). Sicherheitslockerungen (Entwicklungsschlüssel für die Verschlüsselung, private / Plain-HTTP-Webhook-Ziele, Standardbenutzer für Bull Board, deaktiviertes Rate Limiting, offene Origin-Prüfungen, OIDC-Provider über Plain HTTP, SMTP ohne STARTTLS) gelten **nur**, wenn `NODE_ENV` ausdrücklich `development` oder `test` ist; ein nicht gesetzter oder unbekannter Wert gilt als Produktion.
- **Migration:** `WEBSOCKET_PORT` entfällt; provisionieren Sie Stacks neu, die noch einen separaten WebSocket-Port bereitstellen.

### Datenbankkonfiguration

- `DB_HOST` - Datenbank-Host (Standard: `localhost`)
- `DB_PORT` - Datenbank-Port (Standard: `5432`)
- `DB_USERNAME` - Benutzername der Datenbank (Standard: `postgres`)
- `DB_PASSWORD` - Passwort der Datenbank (Standard: `postgres`)
- `DB_DATABASE` - Name der Datenbank (Standard: `postgres`)

### Authentifizierung

**Option 1: Authentifizierung per API-Schlüssel** `STATIC_API_KEY` - Statischer API-Schlüssel für die Authentifizierung

**Option 2: OIDC-Authentifizierung** (`AUTHENTICATION_METHOD=oidc`; `api-key` und `oidc` sind die einzigen Methoden, die der Agent-Manager akzeptiert)

- `OIDC_ISSUER` - Issuer des OpenID-Providers (Pflicht; exakte Übereinstimmung mit `iss`, Discovery unter `<issuer>/.well-known/openid-configuration`)
- `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` - Vertraulicher Client der API für die Token-Introspektion (Pflicht bei `ONLINE`)
- `OIDC_TOKEN_VALIDATION` - `ONLINE` (Standard: Signatur + Introspektion nach RFC 7662) oder `OFFLINE` (nur JWKS-Signatur und Claims)
- `OIDC_AUDIENCE` - Optionale kommagetrennte Audiences; das `aud` des Tokens muss eine davon enthalten
- `OIDC_AUTHORIZED_PARTIES` - Optionale kommagetrennte Erlaubnisliste für `azp` (Client-IDs)
- `OIDC_DISCOVERY_URL` - Optionale Überschreibung der Discovery-URL (der Issuer muss trotzdem übereinstimmen)
- `OIDC_ALLOWED_ALGORITHMS` - Optional; nur asymmetrische Algorithmen (Standard RS/PS/ES 256–512)
- `OIDC_EMAIL_CLAIM` - Claim, der als E-Mail-Adresse des Kontos dient (Standard: `email`)
- `OIDC_CLOCK_TOLERANCE_SECONDS` - Erlaubte Uhrabweichung (Standard: `0`)

Bereitgestellte Manager erhalten `OIDC_ISSUER`, `OIDC_TOKEN_VALIDATION=OFFLINE` und `OIDC_AUTHORIZED_PARTIES=<clientId>` (nie das Client-Secret), sodass nur die Client-Credentials-Token des Controllers akzeptiert werden.

### CORS-Konfiguration

- `CORS_ORIGIN` - Erlaubte CORS-Origins (kommagetrennte Liste). Antworten an aufgeführte Origins erlauben Credentials (nötig für das `HttpOnly`-Cookie mit dem Refresh-Token); der CORS-Preflight akzeptiert `X-CSRF-Token` und `X-Session-Transport`.
  - Produktion (und jeder Betrieb ohne `NODE_ENV=development` / `test`): **Pflicht** Setzen Sie die erlaubten Origins (ohne Wert ist CORS deaktiviert)
  - Entwicklung / Test: Optional - Standardmäßig die lokalen Entwicklungsserver (`http://localhost` und `http://127.0.0.1` auf den Ports 4100-4103, 4200-4202, 4300, 4301, 4400, 4401, 4500) sowie jeder andere Loopback-Origin (Desktop-Konsolen), mit Credentials. Ein wörtliches `*` erlaubt weiterhin jeden Origin, aber ohne Credentials (Cookie-Sitzungen funktionieren dann nicht).
- `WEBSOCKET_CORS_ORIGIN` - Origin-Erlaubnisliste für Socket.IO / VNC (kommagetrennt)
  - Auflösung: `WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*` (Socket.IO). VNC verwendet dieselbe Kette ohne Standardwert `*` (in der Produktion wird blockiert, wenn beide nicht gesetzt sind).

### Rate Limiting

- `RATE_LIMIT_ENABLED` - Rate Limiting aktivieren/deaktivieren (Standard: `false` nur, wenn `NODE_ENV` gleich `development` / `test` ist, sonst `true`, auch bei nicht gesetztem `NODE_ENV`)
- `RATE_LIMIT_TTL` - Zeitfenster in Sekunden (Standard: `60`)
- `RATE_LIMIT_LIMIT` - Maximale Anzahl Requests pro Zeitfenster (Standard: `100`)

### Versand von Container-Statistiken (WebSocket)

- `CONTAINER_STATS_SCHEDULER_INTERVAL` - Millisekunden zwischen den periodischen `containerStats`-Broadcasts pro authentifiziertem Agenten am Gateway `/socket/agents` (Standard: `15000`). Der erste Snapshot wird direkt nach erfolgreichem `login` gesendet; weitere Updates folgen in diesem Intervall, solange mindestens ein Client für diesen Agenten authentifiziert bleibt.

### Konfiguration des Git-Repositorys

**Für HTTPS-Repositorys:** `GIT_REPOSITORY_URL` - URL des Git-Repositorys (HTTPS)

- `GIT_USERNAME` - Git-Benutzername
- `GIT_TOKEN` - Persönliches Zugriffstoken für Git (bevorzugt)
- `GIT_PASSWORD` - Git-Passwort (Alternative zum Token)

**Für SSH-Repositorys:** `GIT_REPOSITORY_URL` - URL des Git-Repositorys (SSH)

- `GIT_PRIVATE_KEY` - Privater SSH-Schlüssel (PEM- oder OpenSSH-Format, ohne Passphrase)

**Geltungsbereich der Zugangsdaten:** Die Workspace-weiten Zugangsdaten (`GIT_TOKEN` / `GIT_PASSWORD` / `GIT_PRIVATE_KEY`) werden nur für Repositorys mit demselben Schema, Host und Port wie `GIT_REPOSITORY_URL` verwendet. Eine Umgebung, die mit einer `gitRepositoryUrl` auf einem anderen Host angelegt wird, wird ohne Zugangsdaten geklont (Git schlägt fehl, statt nachzufragen; es lassen sich also nur öffentliche Repositorys klonen), und ihr Worker erhält diese Variablen nicht; hinterlegen Sie für spätere Pushes und Pulls Zugangsdaten pro Agent über die Umgebungsvariablen dieses Agenten. Ohne `GIT_REPOSITORY_URL` gelten die Workspace-Zugangsdaten nur für Umgebungen ohne eigene `gitRepositoryUrl`. Eine `gitRepositoryUrl` pro Request muss `https://host/path`, `ssh://[user@]host[:port]/path` oder `user@host:path` sein, ohne eingebettete Passwörter / Token, Leerzeichen oder optionsähnliche Hosts und Pfade (sonst `400`). Werte von Zugangsdaten mit Leer- oder Steuerzeichen werden für `.netrc` abgelehnt (`400`).

### Limits der Agent-Worker

- `AGENT_CONTAINER_PIDS_LIMIT` - Prozesslimit (`PidsLimit`) der Agent-Worker-Container (Standard: `4096`; `0` = unbegrenzt).
- `AGENT_CONTAINER_MEMORY_BYTES` - Speicherlimit der Agent-Worker-Container in Byte (Standard: nicht gesetzt = unbegrenzt).
- `AGENT_CONTAINER_NANO_CPUS` - CPU-Limit der Agent-Worker-Container in Einheiten von 10^-9 CPUs, z. B. `2000000000` für zwei CPUs (Standard: nicht gesetzt = unbegrenzt).
- `AGENT_CONTAINER_NO_NEW_PRIVILEGES` - `false` entfernt `no-new-privileges` aus den Worker-Containern; nur für eigene Images gedacht, deren Agenten setuid-Tools wie `sudo` benötigen (Standard: `true`).
- `AGENT_EXEC_MAX_OUTPUT_BYTES` - Maximale Ausgabe, die der Manager von einem Befehl puffert, den er in einem Worker ausführt (`docker exec`); bei größerer Ausgabe schlägt der Aufruf fehl, und der Exec-Stream wird verworfen (Standard: `16777216`, 16 MiB).
- `AGENT_EXEC_TIMEOUT_MS` - Standard-Timeout für Befehle, die der Manager in einem Worker ausführt (Standard: `900000`, 15 Minuten). Git-Klone (60 Minuten), Git Push / Pull / Fetch (30 Minuten) und Prüfbefehle (ihr angefordertes Timeout) verwenden eigene Limits.

Die Limits werden beim Anlegen eines Workers angewendet; bestehende Worker erhalten fehlende Einstellungen bei ihrer nächsten Neuerstellung (z. B. nach einer Änderung von Umgebungsvariablen, die den Container neu erstellt). Siehe [Sicherheit der Container-Images](../security/container-images.md#härtung-der-agent-worker).

### Konfiguration des OpenCode-Agenten

- `OPENCODE_AGENT_DOCKER_IMAGE` - Primäres Worker-Image (Standard: `ghcr.io/forepath/agenstra-manager-worker:latest`)
- `OPENCODE_CONFIG_RELOAD_TIMEOUT_MS` - Wie lange der Manager nach einer Konfigurationsänderung darauf wartet, dass OpenCode seine Instanzen verwirft (`global.disposed`), bevor er fortfährt; bis dahin würden Requests noch mit der alten Konfiguration laufen (Standard: `60000`, Minimum `5000`).
- `OPENCODE_AGENT_OPERATION_WAIT_MS` - Konfigurationssynchronisierungen und MCP-Autorisierungsaufrufe einer Umgebung laufen nacheinander. Ein Autorisierungsaufruf wartet höchstens so lange auf eine laufende Synchronisierung und antwortet dann mit 409 (Standard: `60000`, Minimum `1000`).

### Chat-Runden

- `AGENT_CHAT_TURN_QUEUE_TIMEOUT_MS` - Runden einer sichtbaren Chat-Sitzung laufen nacheinander (überlappende Prompts in einer Agentensitzung würden die Antworten des jeweils anderen erhalten). Eine Runde wartet höchstens so lange auf die vorherige und schlägt dann mit `CHAT_BUSY` fehl (Standard: `900000`, Minimum `10000`). Die Benutzernachricht wird sofort gespeichert und angezeigt.

### Agent Context MCP

- `AGENT_CONTEXT_MCP_MANAGER_URL` - Basis-URL des Managers (einschließlich `/api`), wie sie **aus den Worker-Containern** erreichbar ist, z. B. `http://agent-manager-api:3000/api` auf der Bridge `AGENT_DOCKER_NETWORK` (Standard: leer = Context MCP deaktiviert, Ticket- / Wissenskontext wird weiterhin direkt in die Prompts eingebettet).
- `AGENT_CONTEXT_MCP_ENABLED` - `false` erzwingt den eingebetteten Prompt-Kontext, auch wenn eine URL gesetzt ist (Standard: aktiviert, wenn die URL gesetzt ist).
- `AGENT_CONTEXT_TOKEN_SECRET` - HMAC-Secret für die Kontext-Token pro Agent. Für den Context MCP **in der Produktion Pflicht** (nicht gesetztes oder unbekanntes `NODE_ENV`): mindestens 32 Zeichen (bei einem kürzeren Wert startet der Manager nicht), z. B. `openssl rand -base64 48`. Ohne dieses Secret bleibt der Context MCP deaktiviert, und der Kontext wird in die Prompts eingebettet. Nur `NODE_ENV=development` / `test` greifen ersatzweise auf `ENCRYPTION_KEY` zurück. Eine Rotation macht die Token bis zur nächsten OpenCode-Konfigurationssynchronisierung ungültig.

Siehe [Agent Context MCP](../ai-agents/context-mcp.md).

### Egress-Guard (Filterung des Webverkehrs)

- `AGENT_EGRESS_GUARD_ENABLED` - Erlaubt Egress-Guard-Sidecars pro Agent auf diesem Manager (Standard: `true`).
- `AGENT_EGRESS_GUARD_IMAGE` - Image des Guards (Standard: `ghcr.io/forepath/agenstra-manager-egress-guard:latest`).
- `AGENT_EGRESS_GUARD_MEMORY_MB` - Speicherlimit pro Guard-Container (Standard: `256`).
- `AGENT_EGRESS_EVENTS_COLLECTOR_ENABLED` - Events zu Entscheidungen des Guards sammeln (Standard: `true`).
- `AGENT_EGRESS_EVENTS_POLL_INTERVAL_MS` - Poll-Intervall des Collectors (Standard: `15000`).
- `AGENT_EGRESS_EVENTS_RETENTION_HOURS` - Aufbewahrungsdauer der Events auf dem Manager (Standard: `72`).
- `AGENT_EGRESS_GIT_SSH_ENABLED` - Erlaubt Git über SSH (TCP/22) durch den Guard zu kuratierten Git-Hosting-Anbietern (Standard: `true`). Siehe [Egress-Filterung](../features/egress-filtering.md#git-über-ssh).
- `AGENT_EGRESS_GIT_SSH_HOSTS` - Zusätzliche Hostnamen für Git über SSH, z. B. ein selbst gehostetes GitLab (kommagetrennt; Standard: leer).

Siehe [Egress-Filterung](../features/egress-filtering.md).

### Container-Isolationsstufen

- `AGENT_SANDBOX_RUNTIME` - Name der Docker-Runtime für die Stufe sandboxed (gVisor) (Standard: `runsc-systrap`; muss zu `[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}` passen, andernfalls gilt der Standard).
- `AGENT_SANDBOX_SHARED_NETNS_RUNTIME` - gVisor-Runtime mit `--network=host` für sandboxed-Worker, die den Network Namespace ihres Egress-Guards teilen oder an `AGENT_DOCKER_NETWORK` angebunden sind (Standard: `runsc-systrap-hostnet`; für die Stufe sandboxed erforderlich, solange Egress-Guards aktiviert sind oder ein Agent-Netzwerk konfiguriert ist).
- `AGENT_ISOLATION_SANDBOX_ENABLED` - `false` deaktiviert die Stufe sandboxed auf diesem Manager (Standard: `true`).
- `AGENT_SANDBOX_KVM_RUNTIME` - Name der Docker-Runtime für die Stufe sandboxed-kvm (gVisor auf KVM) (Standard: `runsc-kvm`; gleiche Zeichensatzprüfung wie bei `AGENT_SANDBOX_RUNTIME`).
- `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME` - gVisor-KVM-Runtime mit `--network=host` für sandboxed-kvm-Worker, die den Network Namespace ihres Egress-Guards teilen oder an `AGENT_DOCKER_NETWORK` angebunden sind (Standard: `runsc-kvm-hostnet`; für die Stufe sandboxed-kvm erforderlich, solange Egress-Guards aktiviert sind oder ein Agent-Netzwerk konfiguriert ist).
- `AGENT_ISOLATION_SANDBOX_KVM_ENABLED` - `false` deaktiviert die Stufe sandboxed-kvm auf diesem Manager (Standard: `true`).
- `AGENT_ISOLATION_MICROVM_ENABLED` - `false` deaktiviert die Stufe microvm (KVM-MicroVM) auf diesem Manager (Standard: `true`).
- `AGENT_MICROVM_IMAGE` - Image der MicroVM-Worker und der microvm-Prüfung (Standard: `ghcr.io/forepath/agenstra-manager-worker-microvm:latest`). Es muss ein MicroVM-Worker-Image desselben Releases sein (Label des Bridge-Protokolls `io.agenstra.microvm.protocol`).
- `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS` - Obergrenze der microvm-Prüfung, einschließlich des Bootens der Prüf-MicroVM (Standard: `240000`, Minimum `30000`).
- `AGENT_ISOLATION_PROBE_ENABLED` - `false` deaktiviert die periodische erneute Prüfung; Prüfungen beim Start, auf Anforderung und nach Fehlern laufen weiterhin (Standard: `true`).
- `AGENT_ISOLATION_PROBE_INTERVAL_MS` - Intervall der periodischen erneuten Prüfung, ±10 % Jitter (Standard: `21600000`, Minimum `60000`).
- `AGENT_ISOLATION_PROBE_TIMEOUT_MS` - Obergrenze einer einzelnen Stufenprüfung, ohne Pull des Images (Standard: `90000`, Minimum `5000`).
- `AGENT_ISOLATION_PROBE_IMAGE` - Image für die Prüfung (Standard: leer, verwendet `OPENCODE_AGENT_DOCKER_IMAGE` / `AGENT_DEFAULT_IMAGE`).
- `AGENT_ISOLATION_FAILURE_THRESHOLD` - Anzahl aufeinanderfolgender Runtime-Fehler einer gVisor-Stufe, die eine erneute Prüfung auslösen, pro Stufe gezählt (Standard: `3`).

Die gVisor-Runtimes werden auf dem Docker-Host installiert, nicht im Manager-Container (cloud-init auf provisionierten Servern oder `apps/agenstra/backend-agent-manager/host/agenstra-gvisor.sh`; Release und Prüfsummen sind fest vorgegeben; `GVISOR_RELEASE` / `GVISOR_SHA512` überschreiben sie nur für das eigenständige Skript). Die Host-Vorbereitung macht zuerst und unabhängig von gVisor `/dev/kvm` nutzbar (die Stufe microvm benötigt nur `/dev/kvm`: libvirt und QEMU laufen im MicroVM-Worker-Image); `AGENSTRA_KVM=0` überspringt diesen Schritt. Die gVisor-KVM-Runtimes werden nur registriert, wenn `/dev/kvm` nutzbar ist; `GVISOR_KVM=0` überspringt sie. Siehe [Container-Isolationsstufen](../features/container-isolation.md).

### Build-Argumente der API-Images (Manager / Controller)

Beim Bauen von `Dockerfile.api`-Images, die `/var/run/docker.sock` einbinden:

- `APP_UID` / `APP_GID` - Laufzeitbenutzer `agenstra` (Standard **10001**)
- `DOCKER_GID` - GID der Gruppe `docker` im Container; sollte `stat -c '%g' /var/run/docker.sock` auf dem Host entsprechen (Standard **995**)

### Konfiguration des Git-Autors

- `GIT_AUTHOR_NAME` - Autorname für Git-Commits (Standard: `Agenstra`)
- `GIT_AUTHOR_EMAIL` - Autor-E-Mail für Git-Commits (Standard: `noreply@agenstra.com`)

### Aufnahme von Egress-Events

- `EGRESS_EVENTS_INGEST_INTERVAL_MS` - Millisekunden zwischen den Koordinator-Läufen, die Egress-Guard-Events von den Agent-Managern abholen (Standard: `30000`; `0` deaktiviert). Siehe [Egress-Filterung](../features/egress-filtering.md).
- `EGRESS_EVENTS_INGEST_BATCH_SIZE` - Pro Koordinator-Lauf abgefragte Workspaces (Standard: `10`).

### Dynamische Provider-Plugins

Optionale Laufzeiterweiterungen für Agenten und Chat-Filter. Siehe [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md).

- `AGENSTRA_CONTRIBUTORS` - Pakete mit KI-Assistenten oder Chat-Filtern, durch Kommas getrennt (optional, siehe [Pakete](../features/packages.md)).
- `AGENSTRA_CONTRIBUTORS_CONFIRMED` - Prüfsummen von Paketen ohne vertrauenswürdige Signatur, die laufen dürfen.
- `CONTRIBUTOR_TRUSTED_KEYS` - Öffentliche Schlüssel (PEM) von Herausgebern, deren Pakete ohne Rückfrage laufen.
- `DYNAMIC_CHAT_FILTERS` - Kommagetrennte zusätzliche Pakete für Chat-Filter.
- `DYNAMIC_PROVIDERS_FAIL_FAST` - Bei `true` bricht der Start ab, wenn ein **kritischer** dynamischer Provider nicht geladen werden kann (die Register des Managers sind optional; dies betrifft vor allem die gemeinsame Loader-Richtlinie in Kombination mit kritischen Umgebungsvariablen anderer Services).
- `DYNAMIC_PROVIDER_PLUGIN_PATH` - Absolutes Plugin-Stammverzeichnis für das Laden nach dem Build (standardmäßig nicht gesetzt; verwenden Sie beim Aktivieren von Plugins `/var/lib/forepath/provider-plugins` mit dem Compose-Volume).
- `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Kommagetrennte `npm install`-Ziele, die beim Container-Start in den Plugin-Pfad installiert werden.

## Frontend-Anwendungen (Express SSR)

Die Angular-Apps **agenstra-frontend-agent-console**, **agenstra-frontend-landingpage** und **agenstra-frontend-docs** nutzen dieselbe Express-Schicht für `GET /config` (Proxy für das Laufzeit-JSON) und die Sicherheits-Header. Die folgenden Variablen sind mit Blick auf die Agent Console beschrieben. Sie gelten für alle genannten Apps, sofern die Dokumentation einer App nichts anderes angibt.

### Laufzeitkonfiguration

- `CONFIG` - URL einer entfernten JSON-Konfigurationsdatei, die zur Laufzeit geladen und mit den Standardwerten aus dem Build zusammengeführt wird (optional)
  - Ist sie gesetzt, ruft die Anwendung diese Konfiguration bei der Initialisierung über den Endpoint `/config` ab
  - Die entfernte Konfiguration hat Vorrang vor den Standardwerten aus dem Build
  - Ist sie nicht gesetzt oder schlägt der Abruf fehl, verwendet die Anwendung die Standardwerte aus dem Build
  - Beispiel: `CONFIG=https://config.example.com/agenstra/billing.json` (Billing-Konsole) oder `…/agenstra/landingpage.json` (Landingpage). Overlays der Agent Console gelten pro Bereitstellung (verschachtelter Abschnitt `console`; keine gemeinsame Datei unter `configs/`).
  - Für die Users-Authentifizierung nehmen Sie `authentication: { type: "users", disableSignup: true }` auf, um den Registrierungslink auszublenden und die Registrierung zu deaktivieren, wenn das Backend DISABLE_SIGNUP=true gesetzt hat
- `CONSOLE_PARTS_API_URL` - Nur Agent Console: Adresse der API des Agent Controllers, von der der Server die [Seiten von Paketen](../features/packages.md) holt (Standard: `console.urls.restApi` aus `CONFIG`)

Die Links zu Impressum, Nutzungsbedingungen, Datenschutzerklärung und Statusseite (Anmeldeseiten, unterer Rand der Konsolenseiten, Ende der Dokumentationsseiten) kommen aus `cookieConsent.urls` (`legalDisclosure`, `terms`, `privacyPolicy`, `status`). Installationen mit eigenen Rechtstexten setzen dort ihre URLs; ein leerer Text blendet einen Link aus. In Apps mit Cookie-Hinweis folgt ein Link „Cookie-Einstellungen“, der den Hinweis erneut öffnet; er entfällt, wenn `cookieConsent.enabled` auf `false` steht. Der Statuslink steht auch in der Fußzeile der Landingpage.

#### Härtung des Runtime-Config-Proxys (`/config`)

Ist `CONFIG` gesetzt, ruft der Frontend-Server das entfernte JSON mit zusätzlichen Schutzmaßnahmen ab und validiert es (Abwehr von SSRF/DNS-Rebinding, Größenlimits, Caching-Richtlinie). Das Parsen der Hostnamen-Erlaubnisliste und die Erkennung privater/Loopback-Adressen (einschließlich **IPv6**- und **IPv4-mapped-IPv6**-Adressen) sind in **`@forepath/shared/shared/util-network-address`** implementiert und werden mit der Backend-Validierung der **Client-Workspace-Endpoints** (`CLIENT_ENDPOINT_*`) geteilt.

- `CONFIG_ALLOWED_HOSTS` - Kommagetrennte Erlaubnisliste der Hostnamen für `CONFIG`
  - Produktion: **Pflicht**, wenn `CONFIG` gesetzt ist
  - Ist sie außerhalb der Produktion nicht gesetzt/leer, sind **alle Hosts erlaubt** (bisheriges Verhalten; nicht empfohlen)
  - Mit `*` erlauben Sie jeden Host (nicht empfohlen)
  - Beispiel: `CONFIG_ALLOWED_HOSTS=config.example.com,config2.example.com`
- `CONFIG_ALLOW_INSECURE_HTTP` - Bei `true` sind `http://`-URLs für `CONFIG` in der Produktion erlaubt (Standard: `false`)
- `CONFIG_ALLOW_INTERNAL_HOST` - Bei `true` sind `CONFIG`-Ziele erlaubt, die private oder Loopback-Adressen verwenden bzw. darauf auflösen (Standard: `false`, nicht empfohlen)
- `CONFIG_FETCH_TIMEOUT_MS` - Timeout für den Abruf in Millisekunden (Standard: `10000`, min.: `1000`, max.: `120000`)
- `CONFIG_FETCH_MAX_BYTES` - Maximale Antwortgröße in Byte (Standard: `262144` = 256 KiB, min.: `1024`, max.: `2097152` = 2 MiB)
- `CONFIG_JSON_MAX_DEPTH` - Maximale Durchlauftiefe im JSON beim Zählen der Schlüssel (Standard: `12`, min.: `1`, max.: `32`)
- `CONFIG_JSON_MAX_KEYS` - Maximale Gesamtzahl an JSON-Schlüsseln über alle Objekte/Arrays bis `CONFIG_JSON_MAX_DEPTH` (Standard: `512`, min.: `1`, max.: `10000`)
- `CONFIG_CACHE_TTL_MS` - TTL des prozessinternen Caches für erfolgreiche CONFIG-Abrufe von der Gegenstelle (Standard: `60000`; `0` deaktiviert ihn). Wird von `GET /config` und von der Einbettung in die `index.html` der Konsole (`#runtime-config`) verwendet, sodass der SPA-Bootstrap einen separaten `/config`-Roundtrip vermeiden kann, wenn das HTML bereits aktuelles JSON enthält.

### Content Security Policy (Express)

Jeder Frontend-Server (Konsolen, Landingpages, Docs, einschließlich der vorgerenderten Dateien des delegierenden Fronts) sendet dieselben Sicherheits-Header. Die Richtlinie verwendet für Skripte eine **Nonce pro Antwort**: Der Server fügt `nonce="<nonce>"` in jedes `<script>` des ausgelieferten HTML ein (Inline-Theme-Skript, Snippet von Google Tag Manager, Import Map, Laufzeitkonfiguration, SSR-Event-Replay) und `ngCspNonce="<nonce>"` in `<app-root>`, damit Angular die Nonce auf die von ihm hinzugefügten Styles und Skripte anwendet. Zwischengespeichertes HTML enthält nie eine Nonce; HTML-Antworten tragen `Cache-Control: private, max-age=0, must-revalidate`, und ein `304` lässt den CSP-Header weg, damit der Browser die Richtlinie behält, die zu seiner zwischengespeicherten Kopie passt.

- `CSP_ENFORCE` - Standardmäßig wird `Content-Security-Policy` erzwungen. Setzen Sie `false` (oder `0` / `off` / `no`), um während der Validierung einer Bereitstellung stattdessen `Content-Security-Policy-Report-Only` zu senden.
- `CSP_ALLOW_UNSAFE_EVAL` - Bei `true` wird `'unsafe-eval'` in `script-src` ergänzt (Notlösung für Tags von Drittanbietern, die Strings auswerten, z. B. benutzerdefinierte JavaScript-Variablen in Google Tag Manager). Standard: aus; Monaco und Mermaid benötigen es nicht.
- `CSP_DEFAULT_SRC_EXTRA` - Zusätzliche Origins, die nach `'self'` an `default-src` angehängt werden (gleiche Regeln für die URL-Liste wie bei `CSP_CONNECT_SRC_EXTRA`). Verwenden Sie dies, wenn ein Ressourcentyp keine spezifischere Direktive hat und von einem anderen Origin geladen werden muss.
- `CSP_BASE_URI_EXTRA` - Zusätzliche Origins, die nach `'self'` an `base-uri` angehängt werden (gleiche Regeln für die URL-Liste). Schränkt ein, welche URLs im `<base href>` eines Dokuments stehen dürfen.
- **Verhalten von `connect-src`** `'self'`, die Origins **aller URLs in der Laufzeit-`CONFIG`** (REST-API, WebSocket-Endpoints, OIDC-Issuer, …; bei jedem Abruf von `CONFIG` durch den Server aktualisiert), die Skript-Hosts (`CSP_SCRIPT_SRC_EXTRA` und eingebaute Drittanbieter) sowie `CSP_CONNECT_SRC_EXTRA`. Jeder `http(s)`-Origin erhält zusätzlich sein `ws(s)`-Gegenstück (und umgekehrt) für Socket.IO. Ein pauschales `https:` / `wss:` gibt es **nicht** mehr. Mit `NODE_ENV=development` oder `test` werden die Schema-Schlüsselwörter `http:`, `https:`, `ws:` und `wss:` ergänzt.
- `CSP_CONNECT_SRC_EXTRA` - Zusätzliche Einträge für `connect-src`: komma- oder leerzeichengetrennte vollständige URLs; jede wird auf einen **Origin** normalisiert (`http`, `https`, `ws` und `wss` werden akzeptiert). **Erforderlich** für API- / WebSocket- / Identity-Origins, die der Browser aufruft, wenn sie nicht in der Laufzeit-`CONFIG` stehen (z. B. bei Builds mit eingebauter Umgebung). Beispiel: `CSP_CONNECT_SRC_EXTRA=http://host.docker.internal:3100`
- **Verhalten von `script-src`** `'self' 'nonce-<per response>' 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='` plus Hosts von Drittanbietern. Kein `'unsafe-inline'` und kein `'unsafe-eval'`. Der Hash erlaubt genau den `onload="this.media='all'"`-Handler von Angulars Inline-Critical-CSS. Landingpages erlauben zusätzlich Google Tag Manager (`https://www.googletagmanager.com`, `https://analytics.forepath.io`) und Cloudflare Turnstile (`https://challenges.cloudflare.com`); die Docs erlauben Google Tag Manager.
- `CSP_SCRIPT_SRC_EXTRA` - Gleiches Format der URL-Liste wie bei `CSP_CONNECT_SRC_EXTRA`; jede URL wird auf einen Origin normalisiert und an `script-src` **und** `connect-src` angehängt. Beispiel (Google Tag Manager in einer Konsole): `CSP_SCRIPT_SRC_EXTRA=https://www.googletagmanager.com https://analytics.forepath.io`
- **`worker-src` / `style-src` / `img-src` / `font-src` / `frame-src`** Standardwerte sind `worker-src 'self' blob:`, `style-src 'self' 'unsafe-inline'` (Komponenten-Styles von Angular und Bootstrap), `img-src 'self' data: blob:`, `font-src 'self' data:`, `frame-src 'self' blob:` (PDF-Vorschauen). `object-src` ist `'none'`. Hängen Sie Origins von Drittanbietern mit der passenden Variable `CSP_*_SRC_EXTRA` an (gleiche Regeln für die URL-Liste wie oben).
- `CSP_WORKER_SRC_EXTRA`, `CSP_STYLE_SRC_EXTRA`, `CSP_IMG_SRC_EXTRA`, `CSP_FONT_SRC_EXTRA`, `CSP_FRAME_SRC_EXTRA` - Zusätzliche Origins für diese Direktiven. Beispiel (CSS und Dateien von Google Fonts): `CSP_STYLE_SRC_EXTRA=https://fonts.googleapis.com` und `CSP_FONT_SRC_EXTRA=https://fonts.gstatic.com`
- **`frame-ancestors`** Standard ist `'none'` (nicht gesetzt). **`CSP_FRAME_ANCESTORS` überschreibt die gesamte Quellenliste** (leerzeichengetrennte CSP-Quellen, z. B. `'self'` oder `https://parent.example`); sie wird **nicht** mit `'none'` zusammengeführt. Werte mit `;` oder Zeilenumbrüchen werden abgelehnt und als `'none'` behandelt. Ist die aufgelöste Liste genau `'self'`, sendet die Middleware `X-Frame-Options: SAMEORIGIN`; bei `'none'` sendet sie `X-Frame-Options: DENY`; bei anderen Listen lässt sie `X-Frame-Options` weg, sodass allein `frame-ancestors` das Einbetten steuert.
- Weitere Header: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` sowie in der Produktion `Strict-Transport-Security` und `Cross-Origin-Resource-Policy: same-site`. `X-Powered-By` ist deaktiviert. Fehler werden als reiner Text ohne Stacktraces beantwortet; ein fehlerhafter `Host`-Header wird mit `400` abgelehnt.

### API-Konfiguration

- `API_URL` - Endpoint der Backend-API (Standard: `http://localhost:3100`)
- `WEBSOCKET_URL` - URL des Socket.IO-Namespace clients (Standard: `http://localhost:3100/socket/clients`). Ohne eigenen Wert werden die URLs für Tickets/Status/VNC abgeleitet, indem das Suffix `/socket/clients` ersetzt wird.

### Authentifizierung (Laufzeitkonfiguration)

Die Konsole liest `authentication.config` aus ihrer Laufzeitkonfiguration:

- OIDC: `{ "type": "oidc", "issuer": "https://idp.example.com/realms/agenstra", "clientId": "agent-console", "scope": "openid profile email" }` (öffentlicher SPA-Client, Authorization Code + PKCE; optional `postLogoutRedirectUri`)
- SAML: `{ "type": "saml" }` (Anmeldung über das Backend; Callback-Route `/login/saml/callback`)
- `{ "type": "users" }` oder `{ "type": "api-key" }` wie bisher

## Valkey (oder Redis) und BullMQ (Hintergrund-Jobs)

Die mitgelieferten Compose-Stacks betreiben **[Valkey](https://valkey.io)**, den quelloffenen, Redis-kompatiblen In-Memory-Speicher. Valkey und Redis (7.2+) sind hier austauschbar. Sie konfigurieren die Verbindung mit den `VALKEY_*`-Variablen oder den älteren `REDIS_*`-Namen. Sind beide gesetzt, gilt die Familie, die zu `CACHE_CLIENT` passt (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`), die andere dient als Fallback.

Wird vom **Backend Agent Controller** verwendet. Siehe [Hintergrund-Jobs](./background-jobs.md).

| Variable                                   | Beschreibung                                                                                                                  | Standard                                                                                           |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `VALKEY_HOST`                              | Valkey-Host                                                                                                                   | `localhost` (Compose: `valkey`)                                                                    |
| `VALKEY_PORT`                              | Valkey-Port                                                                                                                   | `6379`                                                                                             |
| `VALKEY_HOST_PORT`                         | Von Compose veröffentlichter Host-Port                                                                                        | `6379`                                                                                             |
| `VALKEY_PASSWORD`                          | Optionales Passwort                                                                                                           | leer                                                                                               |
| `VALKEY_DB`                                | DB-Index von Valkey                                                                                                           | `0`                                                                                                |
| `VALKEY_KEY_PREFIX`                        | Präfix der Schlüssel                                                                                                          | `agenstra-controller`                                                                              |
| `CACHE_CLIENT`                             | Client-Bibliothek für alle Valkey-Verbindungen (BullMQ-Queues, Caches, Update-Zustand): `glide` (Valkey GLIDE) oder `ioredis` | `glide`                                                                                            |
| `QUEUE_ROLE`                               | `api`, `scheduler`, `worker` oder `all`                                                                                       | lokal `all`                                                                                        |
| `QUEUE_WORKER_CONCURRENCY`                 | Gleichzeitige Jobs einer Queue ohne eigenen Wert                                                                              | `5`                                                                                                |
| `QUEUE_WORKER_CONCURRENCY_<QUEUE>`         | Gleichzeitige Jobs einer Queue, siehe [Queues](./background-jobs.md#queues)                                                   | siehe Tabelle der Queues                                                                           |
| `QUEUE_WORKER_QUEUES`                      | Queues, die dieser Worker bedient, durch Kommas getrennt                                                                      | leer (alle)                                                                                        |
| `QUEUE_HISTORY_CLEANUP_INTERVAL`           | Wie oft beendete Jobs nach Ablauf ihrer Zeit gelöscht werden                                                                  | `1h`                                                                                               |
| `DB_POOL_SIZE`                             | Datenbankverbindungen je Prozess                                                                                              | `20`                                                                                               |
| `QUEUE_BULL_BOARD_ENABLED`                 | Bull Board aktivieren                                                                                                         | `false`                                                                                            |
| `QUEUE_BULL_BOARD_PATH`                    | Pfad von Bull Board                                                                                                           | `/admin/queues`                                                                                    |
| `QUEUE_BULL_BOARD_USERNAME`                | HTTP-Basic-Benutzer für Bull Board                                                                                            | `admin` in Entwicklung / Test; sonst **Pflicht**, wenn Bull Board aktiviert ist                    |
| `QUEUE_BULL_BOARD_PASSWORD`                | HTTP-Basic-Passwort für Bull Board                                                                                            | leer; erforderlich, wenn Bull Board aktiviert ist                                                  |
| `OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS`   | Aktualisierungsintervall des models.dev-Katalogs                                                                              | `86400000` (24h); `0` deaktiviert den wiederkehrenden Job                                          |
| `OPENCODE_PROVIDERS_MODELS_DEV_URL`        | URL des Katalog-JSON                                                                                                          | `https://models.dev/api.json`                                                                      |
| `OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS` | Aktualisierungsintervall des MCP-Registry-Katalogs                                                                            | `86400000` (24h); `0` deaktiviert den wiederkehrenden Job                                          |
| `OPENCODE_MCP_REGISTRY_BASE_URL`           | Basis-URL der offiziellen MCP Registry                                                                                        | `https://registry.modelcontextprotocol.io`                                                         |
| `OPENCODE_CONFIG_SYNC_INTERVAL_MS`         | Intervall der dauerhaften OpenCode-Konfigurationssynchronisierung                                                             | `30000`                                                                                            |
| `OPENCODE_CONFIG_SYNC_BATCH_SIZE`          | Synchronisierungsziele pro Koordinator-Lauf                                                                                   | `10`                                                                                               |
| `OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS`    | Wiederholungsintervall für das Schreiben von Layer-Dateien                                                                    | `30000`                                                                                            |
| `OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE`     | Layer-Datei-Ziele pro Koordinator-Lauf                                                                                        | `20`                                                                                               |
| `MCP_OAUTH_CALLBACK_SECRET`                | HMAC-Secret für öffentliche MCP-OAuth-Callbacks                                                                               | Pflicht für **Authentifizieren** beim MCP einer Umgebung; Decabill provisioniert einen Zufallswert |
| `MCP_OAUTH_PUBLIC_BASE_URL`                | Öffentlicher Origin des Controllers für MCP-OAuth-Weiterleitungen (nicht privilegierter Port)                                 | z. B. `http://localhost:3100`; Decabill verwendet `http://{fqdn}:3100`                             |

## OpenSearch (Suchindizes)

Wird vom **Agent Controller** für die Suche in Listen und Typeaheads verwendet. Siehe **[Suchindizes](../features/search-indexes.md)** und **[Systemanforderungen](./system-requirements.md)**.

| Variable                  | Beschreibung                                             | Standard                            |
| ------------------------- | -------------------------------------------------------- | ----------------------------------- |
| `OPENSEARCH_ENABLED`      | Zum Deaktivieren auf `false` setzen                      | `true`                              |
| `OPENSEARCH_HOST`         | Host                                                     | `localhost` (Compose: `opensearch`) |
| `OPENSEARCH_PORT`         | Port                                                     | `9200`                              |
| `OPENSEARCH_NODE`         | Vollständige Node-URL                                    | `http://opensearch:9200` in Compose |
| `OPENSEARCH_USERNAME`     | Optionaler Benutzer für Basic Auth                       | leer                                |
| `OPENSEARCH_PASSWORD`     | Optionales Passwort für Basic Auth                       | leer                                |
| `OPENSEARCH_INDEX_PREFIX` | Präfix der Indexnamen                                    | `agenstra`                          |
| `OPENSEARCH_HOST_PORT`    | Von Compose veröffentlichter Host-Port                   | `9200`                              |
| `SEARCH_REINDEX_INTERVAL` | Intervall der periodischen Neuindizierung (`15m`, ms, …) | `15m`                               |

Produktion: Halten Sie OpenSearch privat; verwenden Sie TLS und Secrets für die Zugangsdaten. Bereitgestellte `agenstra-controller`-Stacks halten OpenSearch ausschließlich im Compose-Netzwerk (keine Veröffentlichung über `OPENSEARCH_HOST_PORT`).

Die Compose-Datei für die lokale Entwicklung bindet die veröffentlichten Ports von Valkey, OpenSearch und MailHog (`VALKEY_HOST_PORT`, `OPENSEARCH_HOST_PORT`, `SMTP_HOST_PORT`, `MAILHOG_HOST_PORT`) an `127.0.0.1`, sodass sie nur vom Entwicklerrechner und nicht aus dem LAN erreichbar sind. Container im Compose-Netzwerk verwenden weiterhin die Servicenamen (`valkey`, `opensearch`, `mailhog`).

Variablen für Scheduler-Intervalle (z. B. `AUTONOMOUS_TICKET_SCHEDULER_INTERVAL_MS`) konfigurieren die Wiederholungsintervalle der **Koordinatoren** in BullMQ.

## Agentenaufgaben

Wird vom **Agent Controller** für [wiederkehrende Agentenaufgaben](../features/agent-tasks.md) verwendet.

| Variable                             | Beschreibung                                                                               | Standard  |
| ------------------------------------ | ------------------------------------------------------------------------------------------ | --------- |
| `AGENT_TASK_SCHEDULER_INTERVAL_MS`   | Intervall des Koordinators (übernimmt fällige Termine, lässt veraltete Läufe fehlschlagen) | `30000`   |
| `AGENT_TASK_SCHEDULER_BATCH_SIZE`    | Pro Koordinator-Lauf übernommene fällige Aufgaben                                          | `25`      |
| `AGENT_TASK_RUN_TIMEOUT_MS`          | Maximale Wartezeit auf die Antwort des Agenten pro Lauf                                    | `1800000` |
| `AGENT_TASK_MIN_INTERVAL_MINUTES`    | Mindestabstand zwischen zwei Terminen einer Aufgabe                                        | `5`       |
| `AGENT_TASKS_MAX_PER_AGENT`          | Aufgaben pro Umgebung (aus der Konsole und vom Agenten angelegt)                           | `25`      |
| `AGENT_TASK_HANDOFF_WAIT_TIMEOUT_MS` | Wie lange ein Lauf auf die Antwort einer Übergabe wartet, bevor er fehlschlägt             | `3600000` |
| `AGENT_TASK_RUN_MAX_HANDOFFS`        | Übergaben, die ein Lauf insgesamt vornehmen darf (jeweils eine offen)                      | `3`       |

## Workspace-Deployments

Wird vom **Agent Controller** für [Workspace-Deployments](../features/deployment.md) verwendet (Läufe von Deployment-Workflows auf Verbindungen zu GitHub Actions, GitLab CI und Jenkins).

| Variable                                | Beschreibung                                                                                                                                 | Standard |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `DEPLOYMENT_RUN_POLL_INTERVAL_MS`       | Intervall des Koordinators, der aktive Läufe beim Provider aktualisiert (`0` deaktiviert)                                                    | `30000`  |
| `DEPLOYMENT_RUN_POLL_BATCH`             | Pro Abfrage aktualisierte aktive Läufe; pro Verlaufssynchronisierung abgeglichene aktivierte Workflows                                       | `50`     |
| `DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS`   | Intervall des Koordinators, der beim Provider gestartete Läufe als `external` importiert (`0` deaktiviert)                                   | `300000` |
| `DEPLOYMENT_REALTIME_RELAY_INTERVAL_MS` | API-Prozess: leitet Änderungen an Läufen / Workflows, die der Queue-Worker vorgenommen hat, an die Konsolen-Sockets weiter (`0` deaktiviert) | `5000`   |

## Agentenübergaben

Wird vom **Agent Controller** für [Agentenübergaben](../features/agent-handoffs.md) verwendet.

| Variable                                  | Beschreibung                                                                                      | Standard  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- | --------- |
| `AGENT_HANDOFF_SCHEDULER_INTERVAL_MS`     | Intervall des Koordinators (lässt hängende Übergaben fehlschlagen, reiht Zustellungen erneut ein) | `60000`   |
| `AGENT_HANDOFF_TURN_TIMEOUT_MS`           | Maximale Wartezeit auf eine Runde des Zielagenten                                                 | `1800000` |
| `AGENT_HANDOFFS_MAX_ACTIVE_PER_WORKSPACE` | Unbeantwortete Übergaben pro Workspace                                                            | `20`      |
| `AGENT_HANDOFF_MAX_DEPTH`                 | Wie oft eine übergebene Aufgabe erneut übergeben werden darf                                      | `3`       |

## OpenTelemetry

Gilt für **Backend Agent Controller** und **Backend Agent Manager**. Siehe [OpenTelemetry](../features/opentelemetry.md).

| Variable                              | Beschreibung                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `OTEL_ENABLED`                        | Muss zum Aktivieren genau `true` sein (Standard: deaktiviert)                                           |
| `OTEL_USERNAME` / `OTEL_PASSWORD`     | HTTP-Basic-Zugangsdaten für den Scrape-Endpoint der Metriken (bei Aktivierung beide Pflicht)            |
| `OTEL_METRICS_PATH`                   | Prometheus-Pfad im HTTP-Root, außerhalb von `/api` (Standard `/otel/metrics`)                           |
| `OTEL_SERVICE_NAME`                   | Name der Service-Ressource (Standard `agenstra-agent-controller` bzw. `agenstra-agent-manager`)         |
| `OTEL_EXPORTER_OTLP_ENDPOINT`         | Optionaler OTLP-HTTP-Endpoint für den Push von Traces, Logs und Metriken (`/v1/metrics` wird angehängt) |
| `OTEL_METRIC_EXPORT_INTERVAL`         | Push-Intervall der OTLP-Metriken in Millisekunden (Standard `60000`)                                    |
| `OTEL_ACTION_CENTER_INTERVAL_SECONDS` | Abfrageintervall der Gauges der Aufgabenzentrale (Standard `300`)                                       |

## Umgebungsspezifische Standardwerte

### Entwicklung

- `NODE_ENV=development` (muss ausdrücklich gesetzt werden: Ein nicht gesetztes `NODE_ENV` erhält die unten aufgeführten Produktionsstandards)
- `CORS_ORIGIN` nicht gesetzt: lokale Entwicklungsserver und Loopback-Origins erlaubt, mit Credentials
- `RATE_LIMIT_ENABLED=false` (praktisch unbegrenzt)
- `RATE_LIMIT_LIMIT=10000`

### Produktion

- `NODE_ENV=production` (gilt auch, wenn `NODE_ENV` nicht gesetzt ist oder einen anderen Wert hat)
- `CORS_ORIGIN` - **Pflicht** (muss gesetzt sein, sonst ist CORS deaktiviert)
- `ENCRYPTION_KEY` - **Pflicht** (ohne ihn schlägt der Start fehl)
- `QUEUE_BULL_BOARD_USERNAME` und `QUEUE_BULL_BOARD_PASSWORD` - **Pflicht**, wenn Bull Board aktiviert ist (sonst schlägt der Start fehl)
- `RATE_LIMIT_ENABLED=true` (Standard)
- `RATE_LIMIT_LIMIT=100` (Standard)

## Weiterführende Dokumentation

- **[Lokale Entwicklung](./local-development.md)** Lokale Einrichtung
- **[Docker-Bereitstellung](./docker-deployment.md)** Containerisierte Bereitstellung
- **[Produktions-Checkliste](./production-checklist.md)** Produktivbereitstellung
- **[Hintergrund-Jobs](./background-jobs.md)** BullMQ-Rollen, Valkey und Koordinatoren
- **[Atlassian-Import](../features/atlassian-import.md)** Import-Funktion, Markierungen und Einstiegspunkte in der Konsole

---

_Anwendungsspezifische Umgebungsvariablen finden Sie in der [Anwendungsdokumentation](../applications/README.md)._
