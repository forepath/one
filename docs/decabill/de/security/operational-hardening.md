<!-- nav: Betriebliche Härtung -->

# Betriebliche Härtung

Diese Seite beschreibt die **umgesetzten** Sicherheitsmaßnahmen von Decabill, die Betreiber und Sicherheitsprüfer kennen sollten. **Namen und Standardwerte der Umgebungsvariablen** finden Sie unter **[Umgebungskonfiguration](../deployment/environment-configuration.md)**.

## Container-Images (Docker)

Die eigenen Decabill-Images sind für den Produktivbetrieb gehärtet. Alle Details: **[Sicherheit der Container-Images](./container-images.md)**.

| Vorgehen                        | Detail                                                                                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Laufzeit ohne Root-Rechte**   | Die Billing API läuft als **`decabill`** (standardmäßig UID/GID **10001**); die Frontend-Server laufen als **`node`** (**1000**).                               |
| **Keine eingebetteten Secrets** | Datenbank, Stripe, Verschlüsselungsschlüssel und API-Schlüssel sind im `ENV` des Images **nicht** vorbelegt; Betreiber übergeben sie bei der Bereitstellung.    |
| **Kein Docker-Socket**          | Der Billing Manager bindet `/var/run/docker.sock` nicht ein; die Bereitstellung nutzt Cloud-APIs und SSH aus den Worker-Prozessen.                              |
| **Image-Scans**                 | `trivy.yaml` im Repository konfiguriert Scans für Dateisystem, Konfiguration und Images; die CI scheitert bei behebbaren Befunden der Stufen HIGH und CRITICAL. |

Stellen Sie **Billing API, Worker und Scheduler** aus **demselben Release-Tag** bereit, wenn sich Migrationen oder Job-Handler ändern.

## Authentifizierungsmodus (Backends)

Die Auflösung ist in **`getAuthenticationMethod`** implementiert (`libs/domains/identity/backend/util-auth/src/lib/authentication-method.ts`):

- Ist **`AUTHENTICATION_METHOD`** auf **`api-key`**, **`users`**, **`oidc`** oder **`saml`** gesetzt, wird dieser Wert verwendet. Jeder andere Wert (einschließlich des entfernten **`keycloak`**) führt zu einem Fehler beim Start.
- Ist **`AUTHENTICATION_METHOD`** **nicht gesetzt**:
  - Ist **`STATIC_API_KEY`** gesetzt → wirksamer Modus **`api-key`**.
  - Andernfalls → wirksamer Modus **`oidc`**.

**`api-key`** ohne **`STATIC_API_KEY`** schlägt zur Laufzeit fehl. Die Health-Endpoints **`/api/health`** und **`/health`** bleiben bewusst ohne Authentifizierung erreichbar.

**Hinweis für Betreiber:** Setzen Sie **`AUTHENTICATION_METHOD`** explizit, wenn Ihre Sicherheitsrichtlinie eine eindeutige Konfiguration verlangt. Siehe **DR-004** unter **[Akzeptierte Risiken](./accepted-risks.md)**.

## Mandantenfähigkeit im Billing Manager

| Maßnahme                       | Zweck                                                                                                                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Header `X-Tenant`**          | Wählt den Mandantenkontext bei HTTP-Requests und beim Handshake des Billing-WebSockets. Wird gegen **`TENANTS`** geprüft (enthält `default`, sofern nicht **`TENANTS_ALLOW_DEFAULT=false`** gesetzt ist; dann werden fehlende, leere oder `default`-Werte abgelehnt); unbekannte IDs → **400**. |
| **`TenantUserGuard`**          | Stellt sicher, dass die **`tenant_id`** authentifizierter Benutzer mit dem Mandanten des Requests übereinstimmt.                                                                                                                                                                                |
| **`STATIC_API_KEY_TENANT_ID`** | Optionale Bindung der Authentifizierung per API-Schlüssel an einen Mandanten.                                                                                                                                                                                                                   |

**Akzeptiertes Risiko [DR-002](./accepted-risks.md#dr-002-geltungsbereich-des-api-schlüssels-bei-mandantenfähiger-abrechnung-static_api_key_tenant_id-nicht-gesetzt):** Mit **`STATIC_API_KEY`** und **ohne** **`STATIC_API_KEY_TENANT_ID`** gewährt ein einziger API-Schlüssel der Bereitstellung **Administratorzugriff auf jeden Mandanten** in **`TENANTS`** (der Mandant wird pro Request über **`X-Tenant`** gewählt). Interaktive Sitzungen mit **oidc** / **saml** / **users** bleiben auf den Mandanten des Benutzers beschränkt.

Code: `libs/domains/decabill/backend/feature-billing-manager/src/lib/guards/tenant-user.guard.ts`, `libs/domains/shared/backend/util-http-context/src/lib/tenant-id.middleware.ts`.

## Stripe-Webhooks

- Webhook-Signaturen werden mit **`STRIPE_WEBHOOK_SECRET`** verifiziert. Ungültige Signaturen werden abgelehnt; deaktivieren Sie die Verifizierung im Produktivbetrieb nicht
- Leiten Sie die Webhook-URL ausschließlich an den Ingress der Billing API weiter; schränken Sie den Zugriff nach Möglichkeit per Netzwerkrichtlinie ein

## Logging und Korrelation

- Die **Correlation-ID-Middleware** läuft in der Billing API als Erstes: Sie übernimmt oder erzeugt `X-Correlation-Id` / `X-Request-Id`, bindet AsyncLocalStorage, setzt den Response-Header und protokolliert **pro Request eine Zugriffszeile** mit **nur dem Pfad** (ohne Query-String) und **`redactSecretsInString`** (Fragmente im Stil von Bearer, Basic und ApiKey sowie E-Mail-Muster).
- **`CorrelationAwareConsoleLogger`** ergänzt die Logs des Nest-Frameworks innerhalb des asynchronen Request-Kontexts um `[corr=…]` (Text) bzw. `correlationId` (JSON).

Code: `libs/domains/shared/backend/util-http-context/`.

Protokollieren Sie keine Stripe-Secrets, vollständigen Kartendaten oder Werte von `STATIC_API_KEY`.

## Laufzeitkonfiguration der Frontends (`GET /config`)

Verweist **`CONFIG`** auf eine entfernte JSON-URL, validieren die Express-Server den Abruf mit **`@forepath/shared/frontend/util-runtime-config-server`**:

- Produktivbetrieb: **HTTPS**, sofern nicht **`CONFIG_ALLOW_INSECURE_HTTP=true`** gesetzt ist; **`CONFIG_ALLOWED_HOSTS`** ist erforderlich, wenn `CONFIG` gesetzt ist.
- Timeout, maximale Größe in Bytes, Form als JSON-Objekt, Content-Type, Blockieren von Weiterleitungen, optionale Grenzen für Schlüsselanzahl und Verschachtelungstiefe.
- DNS-Prüfung gegen Auflösung auf private bzw. Loopback-Adressen (in Ausnahmefällen über **`CONFIG_SKIP_DNS_CHECK`** abschaltbar).
- Die SPA-Shells der Console betten die vorab geladene CONFIG **inline** in `index.html` ein (`#runtime-config`), damit der Bootstrap einen `GET /config` im kritischen Pfad überspringen kann. Leeren Sie nach Änderungen an CONFIG den Cache für HTML und/oder `/config`, falls ein CDN eine veraltete Shell vorhält.
- Die Express-Pfade für Landing Pages und Dokumentation (Prerendering, delegierendes Frontend, SSR) nutzen dieselbe Inline-Einbettung.

**`CONFIG_ALLOWED_HOSTS`** unterstützt **`*`**, um ausdrücklich **jeden Host** zuzulassen. Bevorzugen Sie im Produktivbetrieb explizite Host-Erlaubnislisten.

Gilt für **decabill-frontend-billing-console** und **decabill-frontend-docs**.

Siehe **[Umgebungskonfiguration: Frontend-Anwendungen](../deployment/environment-configuration.md#frontend-anwendungen-express-ssr)**.

## Content Security Policy (Frontend-Express)

- CSP wird **standardmäßig erzwungen** (`CSP_ENFORCE=false` sendet zur Analyse nur Report-only). Jeder Frontend-Server sendet sie, auch für die vorgerenderten Dateien des delegierenden Frontends.
- **`script-src`** verwendet eine **Nonce pro Response**, die in jedes `<script>` des ausgelieferten HTML eingefügt wird (sowie als `ngCspNonce` in `<app-root>`); kein `'unsafe-inline'` oder `'unsafe-eval'` (Monaco und Mermaid benötigen keines von beiden; `CSP_ALLOW_UNSAFE_EVAL=true` ist ein optionaler Ausweg für Tags von Drittanbietern).
- **`style-src`** behält `'unsafe-inline'` für Angular-Komponentenstyles und Bootstrap.
- **`connect-src`** erlaubt nur `'self'`, die Origins der URLs aus der Laufzeitkonfiguration `CONFIG` (API, WebSocket, OIDC-Issuer), Skript-Hosts von Drittanbietern und `CSP_CONNECT_SRC_EXTRA`; tragen Sie API-Origins dort ein, wenn sie nicht in `CONFIG` enthalten sind.
- Die Frontend-Server deaktivieren `X-Powered-By`, beantworten Fehler als reinen Text ohne Stacktraces, und die Consoles binden an `HOST` (Standard `127.0.0.1`; die Images setzen `0.0.0.0`).
- Die Fallbacks für statische Dateien der Console lösen Request-Pfade strikt innerhalb des Build-Verzeichnisses auf (kein `..`, keine Backslashes, kein NUL und keine kodierten Traversal-Zeichen).

Akzeptiertes Risiko: **DR-003** unter **[Akzeptierte Risiken](./accepted-risks.md)**.

## WebSocket-CORS (Billing Manager)

- Der CORS-Origin für Socket.IO wird in der Reihenfolge **`WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*`** aufgelöst (leere Werte bzw. reine Leerzeichen gelten als nicht gesetzt).
- Setzen Sie im Produktivbetrieb vorzugsweise **`WEBSOCKET_CORS_ORIGIN`** (oder zumindest **`CORS_ORIGIN`**) auf die Origins Ihrer Billing Console, statt sich auf `*` zu verlassen.

Das Streaming des Dashboard-Status steht interaktiv authentifizierten Benutzern zur Verfügung, nicht aber Clients mit API-Schlüssel.

## Origin-Erlaubnisliste (unsichere HTTP-Methoden)

**Zustandsändernde** Requests aus dem Browser lassen sich in den Backends per Origin-Erlaubnislisten-Middleware einschränken (`origin-allowlist.middleware.ts` in identity util-auth). Konfigurieren Sie dies entsprechend den Anforderungen Ihrer Bereitstellung.

## Bull Board

Ist Bull Board aktiviert, nutzt `/admin/queues` HTTP-Basic-Authentifizierung und umgeht den HybridAuthGuard der API, damit Betreiber Jobs verwalten können. Schränken Sie den Netzwerkzugriff auf diesen Pfad im Produktivbetrieb ein. Siehe **[Hintergrund-Jobs](../deployment/background-jobs.md)**.

## Bereitstellungs-SSH

Cloud-init-Templates können für die Automatisierung beim ersten Start Root-SSH einrichten. Siehe **DR-001** unter **[Akzeptierte Risiken](./accepted-risks.md)**.

## Weiterführende Dokumentation

- **[Akzeptierte Risiken](./accepted-risks.md)**: DR-001 bis DR-005
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**: Sicherheitsrelevante Umgebungsvariablen
- **[Produktions-Checkliste](../deployment/production-checklist.md)**: Prüfungen vor dem Livegang
- **[Schwachstellenmeldung und Artefakte](./vulnerability-reporting-and-artifacts.md)**: Offenlegung und zugesagte Reaktionszeiten

---

_Zusammenfassungen für Betreiber zu Bereitstellungs-SSH, CSP und Geltungsbereich des API-Schlüssels finden Sie unter [Akzeptierte Risiken](./accepted-risks.md)._
