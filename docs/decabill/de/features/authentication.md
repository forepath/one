<!-- nav: Authentifizierung -->

# Authentifizierung

Authentifizierungssystem mit mehreren Verfahren und konfigurierbarer Benutzerregistrierung für die Billing Console und die Billing-Manager-API.

## Übersicht

Decabill unterstützt fünf Authentifizierungsverfahren:

- **Authentifizierung per API-Schlüssel**: statischer API-Schlüssel für Automatisierung und Betreiberskripte
- **mTLS-Authentifizierung**: Client-Zertifikate einer CA unter Ihrer Kontrolle; voller Zugriff wie beim API-Schlüssel
- **OIDC-Authentifizierung**: beliebiger OpenID-Connect-Provider (z. B. Keycloak)
- **SAML-Authentifizierung**: Single Sign-on mit SAML 2.0
- **Benutzerauthentifizierung**: integrierte Benutzerregistrierung mit JWT

Jedes Verfahren wird über Umgebungsvariablen des Billing Managers konfiguriert. Die Laufzeitkonfiguration der Billing Console muss zum Verfahren des Backends passen.

## Authentifizierungsverfahren

### Authentifizierung per API-Schlüssel

Einfache Authentifizierung mit einem statischen API-Schlüssel. Geeignet für Automatisierung, CI und Bereitstellungen mit nur einem Betreiber.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=api-key
STATIC_API_KEY=your-secure-api-key-here
```

Ist `STATIC_API_KEY` gesetzt und `AUTHENTICATION_METHOD` nicht, kann das Backend den API-Schlüssel-Modus ableiten. Wie die Auflösung funktioniert, beschreibt [Sicherheit – Betriebliche Härtung](../security/operational-hardening.md).

**Funktionen**:

- Alle Requests benötigen den Header `Authorization: Bearer <key>` oder `Authorization: ApiKey <key>`
- Die Authentifizierung per API-Schlüssel gewährt Admin-Rechte auf den Admin-Routen der Abrechnung
- Keine interaktive Benutzeridentität; der WebSocket-Status des Dashboards wird abgelehnt (siehe [Echtzeitstatus](./real-time-status.md))
- Kombinierbar mit [Mandantenfähigkeit](./multi-tenancy.md) und optional `STATIC_API_KEY_TENANT_ID`

### mTLS-Authentifizierung (Client-Zertifikat)

Wie die Authentifizierung per API-Schlüssel, nur ist der Berechtigungsnachweis statt eines gemeinsamen Geheimnisses ein X.509-Client-Zertifikat, das eine CA unter Ihrer Kontrolle ausgestellt hat. Ein vertrauenswürdiges Zertifikat gewährt **vollen Admin-Zugriff auf jeden Endpunkt und jeden WebSocket**, genau wie `STATIC_API_KEY`: Es gibt keine Benutzerkonten, Rollen, persönlichen Zugriffstoken oder Apps. Verwenden Sie dieses Verfahren, wenn Zertifikate ohnehin Ihr bevorzugter Berechtigungsnachweis sind (PKI, Smartcards, kurzlebige CI-Zertifikate) oder wenn ein abgeflossenes Bearer-Secret ein inakzeptables Risiko darstellt.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=mtls
# PEM bundle of the CA(s) that issue API client certificates (inline with \n escapes, or a file)
MTLS_CA_CERT_FILE=/run/secrets/api-client-ca.pem
# Optional: native TLS listener that requests client certificates (see "Presenting the certificate")
MTLS_SERVER_CERT_FILE=/run/secrets/server.crt
MTLS_SERVER_KEY_FILE=/run/secrets/server.key
```

| Variable                                            | Erforderlich | Beschreibung                                                                                                                                                                                           |
| --------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MTLS_CA_CERT` / `MTLS_CA_CERT_FILE`                | ja           | Bundle der vertrauenswürdigen Client-CAs (PEM). Ein selbstsigniertes Client-Zertifikat ohne CA-Flag kann aufgeführt werden, um genau dieses Zertifikat festzulegen.                                    |
| `MTLS_ALLOWED_FINGERPRINTS`                         | nein         | Kommagetrennte SHA-256-Fingerabdrücke (hexadezimal, Doppelpunkte optional). Ist dieser Wert oder `MTLS_ALLOWED_SUBJECTS` gesetzt, muss ein Zertifikat zu einer der Listen passen                       |
| `MTLS_ALLOWED_SUBJECTS`                             | nein         | Kommagetrennte Common Names des Subjects (`CN`)                                                                                                                                                        |
| `MTLS_REVOKED_FINGERPRINTS`                         | nein         | Kommagetrennte SHA-256-Fingerabdrücke, die immer abgelehnt werden (Sperrung ohne CRL)                                                                                                                  |
| `MTLS_ASSERTION_MAX_LIFETIME`                       | nein         | Maximale Lebensdauer einer Zertifikats-Assertion in Sekunden (Standard `300`, maximal `3600`)                                                                                                          |
| `MTLS_ASSERTION_AUDIENCE`                           | Produktion   | Erforderliches `aud` von Zertifikats-Assertions (der öffentliche Origin der API). Pflicht, wenn `NODE_ENV` nicht gesetzt oder `production` ist                                                         |
| `MTLS_ASSERTION_SINGLE_USE`                         | nein         | `true`: Jedes `jti` einer Assertion wird nur einmal akzeptiert (Replay-Cache im Prozess). Für die Browser-Konsolen deaktiviert lassen, da diese eine Assertion wiederverwenden, solange sie gültig ist |
| `MTLS_SERVER_CERT[_FILE]`, `MTLS_SERVER_KEY[_FILE]` | nein         | HTTPS bereitstellen und im TLS-Handshake Client-Zertifikate anfordern. Nicht gesetzt: einfaches HTTP (TLS wird von einem Reverse Proxy terminiert)                                                     |

Die API startet nicht, wenn `MTLS_CA_CERT` fehlt oder ungültig ist. `mtls` wird nie abgeleitet, sondern muss ausdrücklich gewählt werden.

**Anforderungen an Zertifikate** (geprüft für beide Arten, ein Zertifikat vorzulegen):

- aktuell gültig (`notBefore` / `notAfter`), kein CA-Zertifikat, über gültige CA-Zwischenzertifikate mit einer vertrauenswürdigen CA verkettet (Signaturen geprüft; höchstens 5 Zertifikate)
- erweiterte Schlüsselverwendung `clientAuth`, wenn das Zertifikat die erweiterte Schlüsselverwendung einschränkt
- RSA ≥ 2048 Bit, ECDSA P-256 / P-384 / P-521 oder Ed25519
- nicht in `MTLS_REVOKED_FINGERPRINTS` aufgeführt und, sofern konfiguriert, passend zu den Erlaubnislisten

**Zertifikat vorlegen**: Die API akzeptiert beide der folgenden Wege; beide belegen den Besitz des privaten Schlüssels.

1. **TLS-Handshake (natives mTLS)**: Sind `MTLS_SERVER_CERT` / `MTLS_SERVER_KEY` gesetzt, stellt die API HTTPS bereit und fordert ein Client-Zertifikat an. Unbekannte oder fehlende Zertifikate brechen den Handshake nicht ab (Health Checks und Assertion-Clients müssen sich weiterhin verbinden können); jede geschützte Route lehnt den Request dann ab. Am besten geeignet für CLIs und Dienste, die die API direkt erreichen:

   ```bash
   curl --cacert server-ca.pem --cert client.pem --key client.key https://api.example.com/api/clients
   ```

2. **Zertifikats-Assertion** (`Authorization: Certificate <assertion>`): ein kurzlebiges JWS, das mit dem privaten Schlüssel des Zertifikats signiert ist und die Zertifikatskette (`x5c`) enthält. Verwenden Sie diesen Weg, wenn TLS von einem Reverse Proxy terminiert wird, oder aus Browsern (die Konsolen tun dies automatisch). Format:
   - Header `{ "alg": "ES256" | "ES384" | "ES512" | "RS256" | "EdDSA", "typ": "cert-assertion+jwt", "x5c": ["<leaf DER, base64>", "<intermediate>", …] }`; `alg` muss zum Schlüssel des Zertifikats passen
   - Payload `{ "iat", "exp", "jti", "aud"? }` mit `exp - iat ≤ MTLS_ASSERTION_MAX_LIFETIME` (30 s Uhrabweichung werden toleriert)

   Node-Clients können den gemeinsamen Helper verwenden:

   ```ts
   import { createMtlsAssertion } from '@forepath/identity/backend';

   const assertion = createMtlsAssertion({ certificateChain: certificatePem, privateKey: privateKeyPem, lifetimeSeconds: 120 });
   await fetch(`${apiUrl}/clients`, { headers: { Authorization: `Certificate ${assertion}` } });
   ```

**Anmeldung an der Konsole**: Mit `authentication: { type: 'mtls' }` in der Laufzeitkonfiguration der Konsole fragt die Anmeldeseite statt nach einem API-Schlüssel nach einer **Zertifikatsdatei**: einer PEM-Datei mit dem Client-Zertifikat (und den Zwischenzertifikaten) sowie dem privaten PKCS#8-Schlüssel in derselben Datei oder in einer zweiten, optionalen Datei. Die Konsole importiert den Schlüssel als **nicht exportierbaren** WebCrypto-Schlüssel in IndexedDB (Skripte können damit signieren, ihn aber nie auslesen) und signiert dann etwa alle 90 Sekunden eine neue Assertion (Lebensdauer 120 s, `assertionLifetimeSeconds` / `audience` konfigurierbar). HTTP-Requests und Socket.IO-Handshakes übertragen sie wie jeden anderen Berechtigungsnachweis. Abmeldung, ein abgelaufenes Zertifikat oder ein 401 entfernen den gespeicherten Schlüssel. Verschlüsselte Schlüssel und PKCS#12-Dateien werden nicht direkt gelesen; konvertieren Sie sie zuerst:

```bash
openssl pkcs12 -in client.p12 -nodes -out client.pem          # PKCS#12 → PEM (certificate + key)
openssl pkcs8 -topk8 -nocrypt -in client.key -out client.pk8   # PKCS#1 / SEC1 / encrypted → PKCS#8
```

**Client-Zertifikate ausstellen** (Beispiel mit einer eigenen CA):

```bash
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 3650 \
  -subj "/CN=API Client CA" -keyout ca.key -out ca.pem \
  -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign
openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj "/CN=ci-runner" -keyout client.key -out client.csr
openssl x509 -req -in client.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -out client.pem \
  -extfile <(printf "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth")
```

**WebSockets**: Jeder Socket.IO-Namespace akzeptiert dieselben Berechtigungsnachweise wie HTTP (TLS-Client-Zertifikat der Handshake-Verbindung oder `Certificate <assertion>` im Header `Authorization` / in `auth.Authorization`) und gewährt denselben vollen Zugriff wie der API-Schlüssel. Wie bei Sockets mit API-Schlüssel und bei interaktiven Sockets wird das Zertifikat beim Handshake geprüft; bei erneuten Verbindungen wird eine neue Assertion vorgelegt.

**Sicherheitshinweise**:

- Verwenden Sie eine CA, die **ausschließlich für API-Clients** bestimmt ist: Jedes Zertifikat, das sie ausstellt, ist ein Administrator. Schränken Sie gemeinsam genutzte CAs mit `MTLS_ALLOWED_FINGERPRINTS` / `MTLS_ALLOWED_SUBJECTS` ein.
- Sperrinformationen werden nicht abgerufen (kein CRL / OCSP): Bevorzugen Sie kurzlebige Zertifikate und führen Sie kompromittierte in `MTLS_REVOKED_FINGERPRINTS` auf.
- Geben Sie einem Reverse Proxy nie ein Upstream-Client-Zertifikat der vertrauenswürdigen CA: Mit dem nativen Listener würde jeder über diese Verbindung weitergeleitete Request als Proxy authentifiziert.
- Eine Zertifikats-Assertion ist für ihre kurze Lebensdauer (≤ `MTLS_ASSERTION_MAX_LIFETIME`) ein Bearer-Berechtigungsnachweis; setzen Sie `MTLS_ASSERTION_AUDIENCE`, wenn mehrere APIs derselben CA vertrauen. Anders als ein statischer API-Schlüssel läuft sie von selbst ab, und der private Schlüssel verlässt nie den Client.
- Ablehnungen antworten mit `401 Missing client certificate` / `401 Invalid client certificate`; der Grund (abgelaufen, nicht vertrauenswürdig, gesperrt, …) wird nur protokolliert.

### OIDC-Authentifizierung

Provider-unabhängiges OpenID Connect (jeder konforme IdP, z. B. Keycloak, Entra ID, Okta, Auth0, Authentik). Die API agiert als OAuth-2.0-Resource-Server und validiert Access Tokens; die Billing Console meldet sich mit Authorization Code + PKCE an.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=oidc
OIDC_ISSUER=https://idp.example.com/realms/decabill
OIDC_CLIENT_ID=api-client            # confidential client of the API (introspection)
OIDC_CLIENT_SECRET=your-client-secret
OIDC_TOKEN_VALIDATION=ONLINE         # ONLINE (default): signature + RFC 7662 introspection; OFFLINE: JWKS only
OIDC_AUDIENCE=                       # optional, comma-separated; token `aud` must contain one
OIDC_AUTHORIZED_PARTIES=             # comma-separated `azp` allowlist (client ids); this or OIDC_AUDIENCE required in production
JWT_SECRET=your-jwt-secret-key       # signs PAT / app access JWTs
```

| Variable                           | Standard                                    | Zweck                                                                                                            |
| ---------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `OIDC_ISSUER`                      | erforderlich                                | Exakter `iss`; Discovery unter `<issuer>/.well-known/openid-configuration`                                       |
| `OIDC_CLIENT_ID` / `_SECRET`       | erforderlich für `ONLINE`                   | Client-Zugangsdaten für die Token-Introspection                                                                  |
| `OIDC_TOKEN_VALIDATION`            | `ONLINE`                                    | `ONLINE` verlangt zusätzlich `active: true` am Introspection-Endpunkt                                            |
| `OIDC_AUDIENCE`                    | nicht gesetzt                               | Akzeptierte Token auf diese API beschränken (empfohlen, sofern der IdP dies unterstützt)                         |
| `OIDC_AUTHORIZED_PARTIES`          | nicht gesetzt                               | Akzeptierte Token auf diese `azp`-Client-IDs beschränken                                                         |
| `OIDC_DISCOVERY_URL`               | `<issuer>/.well-known/openid-configuration` | Überschreiben, wenn die API den IdP unter einer anderen URL erreicht (der Issuer muss trotzdem übereinstimmen)   |
| `OIDC_ALLOWED_ALGORITHMS`          | RS/PS/ES 256–512                            | Nur asymmetrische Algorithmen; `HS*` und `none` werden immer abgelehnt                                           |
| `OIDC_EMAIL_CLAIM`                 | `email`                                     | Claim, der als E-Mail-Adresse des lokalen Kontos dient                                                           |
| `OIDC_CLOCK_TOLERANCE_SECONDS`     | `0`                                         | Erlaubte Uhrabweichung (maximal 300)                                                                             |
| `OIDC_ALLOW_INSECURE_HTTP`         | `false`                                     | In Produktion werden nur https-URLs des Providers akzeptiert (Issuer, JWKS, Endpunkte), außer bei `true`         |
| `OIDC_ALLOW_UNRESTRICTED_AUDIENCE` | `false`                                     | In Produktion ist `OIDC_AUDIENCE` oder `OIDC_AUTHORIZED_PARTIES` erforderlich, außer bei `true`                  |
| `OIDC_TRUST_EMAIL`                 | `false`                                     | E-Mail-Adressen ohne Claim `email_verified` als bestätigt behandeln (nur wenn der IdP die Adressen kontrolliert) |

Laufzeitkonfiguration der Billing Console (öffentlicher SPA-Client, Authorization Code + PKCE):

```json
{ "authentication": { "config": { "type": "oidc", "issuer": "https://idp.example.com/realms/decabill", "clientId": "console", "scope": "openid profile email" } } }
```

`postLogoutRedirectUri` ist optional.

**Funktionen**:

- Token werden lokal geprüft (JWKS-Signatur, exakter Issuer, Ablauf, optional Audience / `azp`); Token mit einem anderen `typ`-Claim als `Bearer` (ID- bzw. Refresh-Token) werden abgelehnt
- OIDC-Identitäten werden auf die lokale Tabelle `users` abgebildet (`external_provider = oidc`, `external_subject = sub`)
- Der erste Benutzer pro Mandant erhält die Admin-Rolle; **Rollen stammen immer vom lokalen Benutzer**, Rollen-Claims des IdP werden nicht verwendet
- Ein bestehendes lokales Konto wird nur dann per E-Mail verknüpft, wenn die E-Mail-Adresse vertrauenswürdig ist – `email_verified: true` oder gar kein Claim und `OIDC_TRUST_EMAIL=true` / `SAML_TRUST_EMAIL=true` (setzen Sie dies nur, wenn der IdP die Adressen kontrolliert) – und das Konto noch nicht mit einer anderen Identität verknüpft ist. Nicht vertrauenswürdige E-Mail-Adressen werden weder verknüpft noch gespeichert: Das Konto erhält einen nicht zustellbaren Platzhalter `…@external.invalid`, sodass niemand eine Adresse für sich beanspruchen kann (z. B. um per E-Mail zu einem Workspace hinzugefügt zu werden).
- In Produktion ist `OIDC_AUDIENCE` oder `OIDC_AUTHORIZED_PARTIES` erforderlich (sonst schlägt der Start fehl; `OIDC_ALLOW_UNRESTRICTED_AUDIENCE=true` hebt das auf), und Provider-URLs müssen https verwenden (`OIDC_ALLOW_INSECURE_HTTP=true` hebt das auf). ID-Token werden als Bearer-Token abgelehnt (`typ`, `at_hash` / `c_hash`).
- Bereitgestellte OIDC-Konsolen benötigen einen eigenen öffentlichen Konsolen-Client (`oidc.frontendClientId`, verschieden von `oidc.clientId`) oder eine `oidc.audience`, damit die Konsolen-API nie Token des eigenen Service-Clients der API akzeptiert. Bereitgestellte Manager validieren OFFLINE gegen den Client des Controllers (`oidc.clientId`) oder eine `oidc.audience`, von denen eines erforderlich ist, und erhalten nie das Client-Secret.
- Bereitgestellte SAML-Konsolen benötigen `saml.idpSsoUrl`, `saml.idpCert` und `saml.idpIssuer` (die Entity-ID des IdP): Das Backend startet in Produktion ohne `SAML_IDP_ISSUER` nicht. Bestellungen, denen eine dieser Einstellungen fehlt, werden abgelehnt, bevor sie aufgegeben werden. Früher ohne Entity-ID des IdP bereitgestellte Stacks müssen `SAML_IDP_ISSUER` in ihre Backend-Umgebung aufnehmen, bevor sie 6.x-Images beziehen.
- Die Bindung per E-Mail lässt sich auf Domains unter Ihrer Kontrolle beschränken: `OIDC_LINK_EMAIL_DOMAINS` / `SAML_LINK_EMAIL_DOMAINS` (kommagetrennt, ohne Beachtung der Groß-/Kleinschreibung). Ist der Wert gesetzt, wird ein bestehendes, nicht verknüpftes Konto nur gebunden, wenn seine E-Mail-Domain aufgeführt ist; andernfalls wird die Anmeldung mit `This email address is already in use by another account.` abgelehnt. Neue Konten folgen weiterhin den unten beschriebenen Regeln zur automatischen Bereitstellung. Beim Start warnt die API einmalig, wenn die Bindung per E-Mail aktiv ist, keine Erlaubnisliste gesetzt ist und der Issuer jedem die Registrierung erlaubt (Microsoft `common` / `organizations` / `consumers`, Google, Apple, GitHub).
- Neue Konten werden standardmäßig bei der ersten Anmeldung in jedem Mandanten angelegt. Mit mehreren Mandanten hinter einem IdP setzen Sie `EXTERNAL_AUTH_AUTO_PROVISION_TENANTS` (kommagetrennte Mandanten-IDs oder `none`), damit IdP-Benutzer keinen leeren Mandanten übernehmen können; anderswo können sich nur bestehende oder verknüpfbare Konten anmelden. Der erste Benutzer eines Mandanten wird atomar Admin (gleichzeitige erste Anmeldungen können nicht beide Admin werden).
- SAML Single Logout (SLO) ist nicht implementiert: Eine Abmeldung beim IdP beendet keine bestehende Konsolensitzung; verwenden Sie `POST /auth/logout` (oder machen Sie alle Sitzungen des Benutzers ungültig).
- Konsolensitzungen sind an das Verfahren gebunden, das sie ausgestellt hat: Nach einem Wechsel zwischen `users` und `saml` werden bestehende Sitzungen des anderen Verfahrens abgelehnt.
- Gesperrte Benutzer werden abgelehnt; die `tenant_id` pro Benutzer wird erzwungen
- Scopes von OIDC-Token werden nicht durchgesetzt (unverändert); PAT-Scopes schon

### SAML-Authentifizierung

Single Sign-on mit SAML 2.0. Die API ist der SAML-Service-Provider; nach einer validierten Assertion stellt sie dasselbe Sitzungs-JWT aus wie im Benutzermodus (`amr: ["saml"]`).

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=saml
SAML_IDP_SSO_URL=https://idp.example.com/sso          # HTTP-Redirect binding
SAML_IDP_CERT="-----BEGIN CERTIFICATE-----..."        # PEM or bare base64; several allowed
SAML_IDP_ISSUER=https://idp.example.com/entity        # required in production: pin the IdP entity id
SAML_SP_ENTITY_ID=https://console.example.com         # default: origin of SAML_SP_ACS_URL
SAML_SP_ACS_URL=https://console.example.com/api/auth/saml/acs
SAML_FRONTEND_CALLBACK_URL=https://console.example.com/login/saml/callback
JWT_SECRET=your-jwt-secret-key
```

Optional: `SAML_NAMEID_FORMAT` (Standard `urn:oasis:names:tc:SAML:2.0:nameid-format:persistent`; `unspecified` lässt ihn weg; transiente NameIDs werden abgelehnt), `SAML_EMAIL_ATTRIBUTE` (Standard: `email`, `mail`, `urn:oid:0.9.2342.19200300.100.1.3`, der emailaddress-Claim oder eine NameID im E-Mail-Format), `SAML_WANT_ASSERTIONS_SIGNED` / `SAML_WANT_RESPONSE_SIGNED` (Standard `true`; nicht beide `false`), `SAML_SP_PRIVATE_KEY` (AuthnRequests signieren), `SAML_SP_DECRYPTION_PRIVATE_KEY` (verschlüsselte Assertions), `SAML_CLOCK_SKEW_MS` (Standard `0`).

Laufzeitkonfiguration der Billing Console: `{ "authentication": { "config": { "type": "saml" } } }`.

**Ablauf**:

1. Die Konsole erzeugt einen PKCE-Verifier und öffnet `GET /api/auth/saml/login?code_challenge=…&redirect=/path`.
2. Der IdP sendet die Antwort per POST an `POST /api/auth/saml/acs`; die API prüft Signatur, Audience (SP-Entity-ID), `InResponseTo` (einmalig verbraucht; unaufgeforderte bzw. vom IdP initiierte Antworten werden abgelehnt) und Wiederverwendung der Assertion.
3. Die API leitet mit einem Einmalcode (60 s) auf `SAML_FRONTEND_CALLBACK_URL?code=…` weiter.
4. Die Konsole löst ihn bei `POST /api/auth/saml/token` mit `{ "code", "codeVerifier" }` ein und erhält das Sitzungs-JWT.

APIs mit mehreren Mandanten: Die Browser-Weiterleitung zu `GET /api/auth/saml/login` kann keinen `X-Tenant` übertragen, daher übergibt die Konsole `tenant=<id>` (wie der Header gegen `TENANTS` geprüft). Der Mandant wird an den einmaligen Relay State gebunden und am ACS wiederhergestellt; der Code-Austausch verlangt dann denselben Mandanten (`X-Tenant`).

`GET /api/auth/saml/metadata` liefert die SP-Metadaten für die Konfiguration des IdP. Die Abmeldung verwendet wie im Benutzermodus `POST /auth/logout`. Passwortanmeldung, Registrierung und lokale 2FA-Endpunkte stehen nicht zur Verfügung. Identitätszuordnung, Rollen, Sperrung und Mandanten funktionieren wie im OIDC-Modus (`external_provider = saml`, `external_subject` = NameID).

### Benutzerauthentifizierung

Integrierte Benutzerregistrierung und -authentifizierung mit JWT-Token.

**Konfiguration**:

```bash
AUTHENTICATION_METHOD=users
JWT_SECRET=your-jwt-secret-key
DISABLE_SIGNUP=false
DISABLE_FORCE_LOGIN_2FA=false
PRODUCT_NAME=Decabill  # Issuer label on TOTP QR / authenticator entries (default: Forepath)
WEBAUTHN_RP_ID=example.com  # Optional: WebAuthn relying party ID (default: hostname of the first usable WEBAUTHN_ORIGINS / CORS_ORIGIN entry)
WEBAUTHN_ORIGINS=https://billing.example.com  # Optional: console origins allowed for security keys (default: CORS_ORIGIN)
```

**Funktionen**:

- Benutzerregistrierung mit E-Mail-Adresse und Passwort
- E-Mail-Bestätigung mit 6-stelligen alphanumerischen Codes (atomar verbraucht; auch bei Nebenläufigkeit nur einmal verwendbar)
- Zurücksetzen des Passworts (Rücksetzcodes atomar verbraucht; auch bei Nebenläufigkeit nur einmal verwendbar)
- JWT-basierte Authentifizierung (Ablauf nach 7 Tagen)
- **2FA bei der Anmeldung** (standardmäßig erzwungen): E-Mail-OTP, sofern keine Authenticator-App eingerichtet ist; setzen Sie `DISABLE_FORCE_LOGIN_2FA=true`, damit 2FA nur auf Wunsch aktiv ist. E-Mail-OTP-Codes werden atomar verbraucht (auch bei Nebenläufigkeit nur einmal verwendbar).
- Selbstverwaltung von Authenticator-App, Sicherheitsschlüsseln und Passkeys (WebAuthn) sowie E-Mail-2FA; Admins können die Authenticator-App oder die Sicherheitsschlüssel eines Benutzers entfernen; siehe [Sicherheitsschlüssel und Passkeys (WebAuthn)](#sicherheitsschlüssel-und-passkeys-webauthn)
- Selbstständige Passwortänderung in den Sicherheitseinstellungen (aktuelles Passwort, neues Passwort, Bestätigung; nur für das eigene Konto)
- Der Kontoname für TOTP-QR-Code bzw. Authenticator-App verwendet `PRODUCT_NAME` (ersatzweise `Forepath`) plus die E-Mail-Adresse des Benutzers
- Der erste registrierte Benutzer erhält die Admin-Rolle
- Benutzerverwaltung durch Admins (Anlegen, Anzeigen, Ändern, Löschen, Sperren, Entsperren)
- Registrierung optional deaktivierbar für kontrolliertes Onboarding
- **Persönliche Zugriffstoken (PATs)** für Maschinen- und API-Automatisierung (siehe unten)

### Persönliche Zugriffstoken (Modi users, oidc und saml)

An Benutzer gebundene Token für Skripte und CI (z. B. zum Erfassen von Nutzung). Sie sind **kein** Anmeldepasswort für die Billing Console. **Nicht verfügbar**, wenn `AUTHENTICATION_METHOD=api-key` oder `mtls` gesetzt ist.

| Thema                         | Verhalten                                                                                                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anlegen / Ändern / Widerrufen | Seite **Zugriffstoken** der Konsole (`/settings/tokens`); nur in einer interaktiven Konsolensitzung (Passwort-, OIDC- oder SAML-Sitzung)                               |
| Austausch                     | Nur `POST /auth/token` mit `{ "token": "fp_pat_…" }` (ohne E-Mail) → JWT mit `amr: ["pat"]` und `scopes`                                                               |
| Rohes PAT als Bearer          | Nur beim [MCP-Server](./mcp-server.md) (`/api/mcp`): `Authorization: Bearer fp_pat_…` wird im Prozess wie bei `POST /auth/token` ausgetauscht; überall sonst abgelehnt |
| Konsole                       | Die Anmeldung lehnt `fp_pat_`-Secrets ab; die SPA lehnt JWTs ab, deren `amr` `pat` enthält                                                                             |
| WebSockets                    | Nur mit dem Scope `websocket:<socket>:read` des Sockets; jedes Ereignis wird durch seine Domain-Scopes begrenzt (siehe [WebSockets](#websockets))                      |
| OIDC / SAML                   | Der lokale `users`-Eintrag wird bei der ersten Anmeldung verknüpft (`external_subject`); Verwaltung und Austausch von PATs erfordern `JWT_SECRET`                      |
| Scopes                        | `BILLING_PAT_SCOPES` (siehe [Scope-Modell](#scope-modell)); jeder Scope wird über `@RequireScopes` durchgesetzt                                                        |

Für Automatisierung mit mehreren Mandanten sind PATs einem gemeinsamen `STATIC_API_KEY` vorzuziehen (siehe akzeptiertes Risiko DR-002).

Beim Ändern eines Tokens ändern sich nur **Name** und **Scopes**; das Secret wird dabei nie rotiert. Ausgetauschte PAT-JWTs enthalten `patId`; jeder Request prüft den PAT-Eintrag erneut, sodass **Widerruf**, **Ablauf** und **Änderungen der Scopes** sofort wirksam werden. Auch eine **Herabstufung der Rolle** wirkt sofort: Die Rollen eines Requests stammen aus dem aktuellen Datenbankbenutzer (nicht aus dem JWT-Claim), reine Admin-Scopes werden aus den effektiven Berechtigungen entfernt, und eine Änderung der Benutzerrolle erhöht `tokenVersion`, sodass ausstehende JWTs abgelehnt werden.

#### Scope-Modell

Scopes folgen dem Muster `<resource>:<level>` mit drei hierarchischen Stufen je Ressource (ähnlich den Berechtigungen von GitHub-Token):

| Stufe   | Gewährt                                                                                                              | Schließt ein       |
| ------- | -------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `read`  | Lesende Operationen außerhalb des Admin-Bereichs                                                                     | —                  |
| `write` | Alle übrigen Operationen außerhalb des Admin-Bereichs auf der Ressource                                              | `read`             |
| `admin` | Operationen, die Admins und ihrer Konsole / API vorbehalten sind (zusätzlich Admin- oder Manager-Rolle erforderlich) | `write` und `read` |

`:admin`-Scopes können nur Admins und Managern gewährt werden und werden aus den effektiven Berechtigungen entfernt, wenn der Benutzer keines von beiden ist. Routen ohne `@RequireScopes` lehnen PATs ab (Fail-closed). Den erforderlichen Scope jeder Operation führt die OpenAPI-Spezifikation als Rollennamen in deren `bearerAuth`-Sicherheitsanforderung auf; sind mehrere aufgeführt (z. B. `invoices:admin` und `letters:admin` für den Versand einer Rechnung als Brief), benötigt der Token alle.

**Datensätze anderer Benutzer:** Kundenrouten, über die Admins auch auf fremde Datensätze zugreifen können (Wiederholen/Abbrechen von Nachbestellungen, Rechnungs-PDFs/Anlegen/Stornieren nach Abonnement, Projekttickets, Kommentare, Anhänge, Meilensteine, Zeiteinträge, Projektdetails/-zusammenfassung), erfordern für PATs auf dem Pfad zu fremden Datensätzen den `:admin`-Scope der Ressource (z. B. `invoices:admin`, `subscriptions:admin`, `tickets:admin`, `projects:admin`). Der Scope auf Routenebene deckt nur die eigenen Datensätze des Aufrufers ab; interaktive Admin-Sitzungen sind nicht betroffen.

| Ressource             | Stufen               | Umfang                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `catalog`             | read / admin         | Tarife/Servicetypen, Bestelloptionen, Add-ons/Zähler von Tarifen, Preisvorschau; admin: Katalogverwaltung (Tarife, Typen, Add-ons, Zähler, Skripte) und Vorschau der Katalogpreise je Währung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `subscriptions`       | read / write / admin | Abonnements, Positionen, Server, Container, Nachbestellungen, Verfügbarkeit, Konfigurationsänderungen; admin: alle Abonnements und Positionen, Dienste sperren / entsperren                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `dns`                 | read / write / admin | DNS der eigenen Services (Add-on DNS): Zonen, Subdomains und Einträge; write: Einträge, Subdomains beanspruchen, eigene Domains hinzufügen, zuordnen und entfernen (eigene DNS-Konten: `cloud_accounts`); admin: DNS-Zonen, Angebote in Tarifen und DNS aller Services                                                                                                                                                                                                                                                                                                                                                                                                               |
| `domains`             | read / write / admin | Registrierte Domains (Add-on Domain): eigene Domains, Endungen, Verfügbarkeit; write: Nameserver, Sperre, Datenschutz, DNSSEC, Kontakte, verlängern, erneut versuchen; admin: Domains aller Kunden. Der Transfercode braucht eine angemeldete Sitzung                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `domain_contacts`     | read / write / admin | Kontakte der Domain-Inhaber (personenbezogene Daten); admin: Kontakte aller Kunden                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `orders`              | read / write / admin | Artikelbestellungen im Shop; write: eigene Bestellungen aufgeben und stornieren; admin: alle Artikelbestellungen, bestätigen / ablehnen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `invoices`            | read / write / admin | Rechnungen und PDFs; write: bezahlen; admin: manuelle Rechnungen, ausstellen, stornieren, als bezahlt markieren, versenden (E-Mail, über den Spooler) und als versendet markieren                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `customer_profile`    | read / write / admin | Eigenes Kundenprofil und automatische Abrechnung; admin: alle Kundenprofile, deren Währung, eigene Daten, Vertrauensscore, erneute Prüfung der USt-IdNr. und automatische Abrechnung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `supplier_profile`    | admin                | Lieferantenprofile und -verträge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `employee_profile`    | admin                | Eigenes Mitarbeiterprofil (Admins und Manager); Verwaltung aller Mitarbeiterprofile und internen Stundenkostensätze, Neubewertung von Stunden (nur Admin-Rolle); mit der Admin-Rolle schaltet der Scope außerdem interne Kosten (Personalkosten, Marge, Fahrerzeitkosten) in den Statistiken zu Projekten, Übersicht, Fuhrpark und Kostenstellen frei                                                                                                                                                                                                                                                                                                                                |
| `supplier_invoices`   | admin                | Lieferantenrechnungen (Ausgaben)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `usage`               | read / admin         | Nutzungszusammenfassungen; admin: Nutzung erfassen, Zähler von Abonnements und Zählereinträge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `promotions`          | read / write / admin | Aktionen prüfen und auflisten; write: einlösen; admin: Aktionen verwalten                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `offers`              | read / write / admin | Angebote; write: annehmen/ablehnen; admin: Angebote verwalten, versenden (E-Mail, über den Spooler), als versendet markieren                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `documents`           | read / write / admin | Zu unterzeichnende Dokumente: eigene Dokumente (als Unterzeichner, Kopieempfänger oder für den Kunden freigegeben) und deren PDFs; write: unterzeichnen, ablehnen, Codes anfordern, Papierunterschriften für eigene Parteien hochladen; admin: Dokumente, Parteien, Verknüpfungen, senden, zurückziehen, erneut senden, ersetzen, zustellen (für Briefe mit `letters:admin`) und drucken (mit `spooler:admin`), Vorlagen und Bausteine, Papier-Uploads im Namen eines Unterzeichners, Signaturschlüssel; Veröffentlichen und Signaturschlüssel erfordern die Admin-Rolle                                                                                                             |
| `letters`             | admin                | Physische Briefe über den Postdienstleister (sie kosten Geld): zusätzlich zu `invoices:admin` / `offers:admin` / `dunning:admin` für die Aktionen zum Briefversand erforderlich; To-dos zu Briefen in der Aufgabenzentrale                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `dunning`             | admin                | Mahnwesen: Mahnstufen, Fälle und Vorschläge, Mahnungen ausstellen / versenden / markieren, pausieren, fortsetzen, Gebühren erlassen, Kunden ausschließen; To-dos zum Mahnwesen in der Aufgabenzentrale                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `collection`          | admin                | Übergabe an das Inkasso (überträgt Schuldnerdaten an ein Inkassounternehmen): übergeben, erneut versuchen, Auszahlungen, abschließen, Notizen, Fallakten; To-dos zum Inkasso in der Aufgabenzentrale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `spooler`             | admin                | Spooler: Jobs auflisten, deren Dateien herunterladen, erneut versuchen und abbrechen; zusätzlich zum Domain-Scope (`<domain>:admin`) für jede Route `POST …/spool` erforderlich: Ausdrucke (Etiketten, Lagerbelege, Aufwandsberichte) sowie Admin-Downloads und -Exporte (Rechnungsdokumente, Mahnungen, Inkasso-Fallakten, Angebote, Dokumente von Lieferantenrechnungen, DATEV-Exporte, Buchhaltungsexporte, Belege, Kontoauszugsdateien, CSVs der Umsatzsteuer-Voranmeldung, CSVs des Kostenstellenjournals, Fahrtenbücher, Unfallberichte, Fuhrparkdateien); für Aktionen an einem Job ist außerdem der Domain-Scope seiner Art erforderlich (siehe [Spooler](./spooler.md#api)) |
| `projects`            | read / admin         | Projekte und Zusammenfassungen; admin: Projektverwaltung, Aufwandsberichte, Aufwandsabrechnung (Zeit und Reisen), Projektstatistiken (die darin enthaltenen internen Kosten erfordern zusätzlich die Admin-Rolle und `employee_profile:admin`)                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `milestones`          | read / admin         | Projektmeilensteine; admin: anlegen, ändern, sperren, löschen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `time_entries`        | read / admin         | Zeiteinträge von Projekten; admin: anlegen, ändern, löschen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `tickets`             | read / write / admin | Projekttickets und Aktivität; write: Kommentare; admin: anlegen, ändern, löschen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `attachments`         | read / admin         | Anhänge von Projekttickets; admin: hochladen, löschen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `billing`             | admin                | Abrechnungszusammenfassung, Admin-Übersicht, Fähigkeiten, Steuervorschau, „Jetzt abrechnen“, Statistiken, Standardbedingungen für Dokumente; Lesen von Wechselkursen (`GET /admin/billing/exchange-rates*`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `settings`            | admin                | Mandanten- bzw. globale Einstellungen (`/admin/billing/settings*`): Aussteller, Buchhaltung, DATEV, Dokument-Branding, Bedingungen und Hinweise, Nummernkreise, Währungen. Nur Admin-Rolle (keine Manager); To-dos zur Einrichtung in der Aufgabenzentrale                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `exchange_rates`      | admin                | Änderungen an Wechselkursen, die für jeden Mandanten gelten: manuelle Kurse und Abruf von der EZB (`POST /admin/billing/exchange-rates*`, `POST /admin/billing/accounting/fx-rates*`); das Lesen bleibt bei `billing:admin` / `accounting_audit:admin`                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `action_center`       | admin                | Ansicht der Aufgabenzentrale, Stummschalten und Aufheben von Stummschaltungen (Admins und Manager); jede To-do-Gruppe benötigt zusätzlich ihren Domain-Scope (z. B. Einrichtungseinträge `settings:admin`, Forderungen `invoices:admin`)                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `notifications`       | read / write         | Eigener Benachrichtigungsverlauf (gespeicherte Server-Ereignisse des Token-Benutzers, jede Rolle): read = `GET /in-app-notifications`; write = als gelesen markieren, entfernen und leeren                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `inventory`           | admin                | Lager: Lagerorte, Fächer, Artikel, Lagerbewegungen, Entnahmeanfragen und deren Dokumente; Socket-Ereignisse des Lagers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `files`               | admin                | Datei-Explorer für den verwalteten Speicher: liest und lädt gespeicherte Dokumente **aller** Domains (Rechnungen, Angebote, Mahnungen, Buchhaltungsexporte, Fuhrpark- und Projektdateien) und reicht damit weiter als der jeweilige Domain-Scope; vergeben Sie ihn nur an Token, die jedes gespeicherte Dokument sehen dürfen                                                                                                                                                                                                                                                                                                                                                        |
| `datev`               | admin                | DATEV-Exporte                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `accounting_audit`    | admin                | Lesezugriff auf die Buchhaltung: Journal, Konten, Berichte, Auszüge, Umsatzsteuer-Voranmeldungen, Banklisten, Exporte (Token für Prüfer bzw. Steuerberater)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `accounting`          | admin                | Schreibzugriff auf die Buchhaltung: Buchungen, Importe, Abgleich, Abschluss, Kontenrahmen, Einstellungen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `cost_centers`        | admin                | Kostenrechnung: Kostenstellen, Standardzuordnungen, Budgets, Kostenstellenjournal, Umbuchungen, Umlageschlüssel und -läufe, Statistiken                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `vehicles`            | admin                | Fuhrpark: Fahrzeuge, Zusammenfassung, Statistiken, Tank- und Ladeeinträge, Wartung, Fahrer und Führerscheinkontrollen, Unfälle, Fotos und Dokumente ([Fahrzeuge und Fahrtenbuch](./vehicles.md#zugriff))                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `vehicle_trips`       | read / admin         | Fahrtenbuch; read: Geschäftsfahrten zu den eigenen Projekten des Aufrufers (Kunden); admin: Fahrten, Revisionen, Tracks, GPX-Import, Fahrtenbuch-PDF, Kartenkonfiguration und Geocoding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `vehicle_telematics`  | admin                | Nur Telematik-Eingang (`POST /admin/billing/vehicle-telematics/positions`): allein ausreichend für Telematik-Token, die das Fahrtenbuch weder lesen noch ändern können                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `websocket:billing`   | read                 | `socket/billing` (Dashboard-Status, Zähler von Abonnements)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `websocket:projects`  | read                 | `socket/projects` (Ereignisse des Projektboards)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `websocket:inventory` | read                 | `socket/inventory` (Lagerereignisse; die Ereignisse erfordern außerdem `inventory:admin`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `websocket:live`      | read                 | `socket/live` (Hinweise, dass sich ein Eintrag geändert hat; nur für Bereiche, deren Lese-Scope das Token hat)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `users`               | admin                | Benutzerverwaltung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `webhooks`            | admin                | Webhook-Endpunkte                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `mcp`                 | write                | Zugang zum [MCP-Server](./mcp-server.md) für KI-Clients; was der Client darf, bestimmen die anderen Scopes. Nur für PATs, nicht für Apps, und nie Teil von „Alle auswählen“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `updates`             | admin                | Prüfungen auf Anwendungsupdates                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Gespeicherte Token wurden auf dieses Modell migriert (`RefactorBillingPatScopes1793600000000`); ältere Scopes, die sich nur durch zusätzliche Schreibrechte abbilden ließen, wurden entfernt, sodass betroffene Token neu ausgestellt werden müssen.

**Inkompatible Änderung (Aufteilung von Scopes, ohne Migration):** `settings:admin`, `exchange_rates:admin` und `vehicle_telematics:admin` wurden aus umfassenderen Scopes herausgelöst. Token und App-Autorisierungen, die `billing:admin` für Einstellungen oder Wechselkursänderungen, `accounting:admin` für Wechselkursänderungen der Buchhaltung oder `vehicle_trips:admin` für den Telematik-Eingang verwendet haben, erhalten auf diesen Routen 403 und müssen mit dem neuen Scope neu ausgestellt (oder geändert) werden.

**Nur interaktive Routen:** Token- und App-Verwaltung (`/auth/tokens*`, `/apps*`), die MCP-Einstellungen (`/mcp-settings*`) sowie die Routen der Freigabeseite (`/auth/apps/authorize`, `/auth/apps/grants*`) akzeptieren nie PATs oder App-Token, unabhängig von deren Scopes.

#### WebSockets

PAT-JWTs und App-Access-Tokens (Maschinen-Token) dürfen die Socket.IO-Namespaces wie Konsolensitzungen nutzen, mit denselben Einschränkungen wie die REST-API. Interaktive Sitzungen sind nicht betroffen; `STATIC_API_KEY` erhält weiterhin keine Benutzer-Streams.

| Thema                        | Verhalten                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verbindung                   | `Authorization: Bearer <JWT>` und der Mandanten-Handshake wie bei Konsolensitzungen, dazu `websocket:<socket>:read` für diesen Namespace; andernfalls wird der Handshake abgelehnt                                                                                                                                                                                                                  |
| Billing-Socket               | `subscribeDashboardStatus` / `subscribeSubscriptionMeters` benötigen `subscriptions:read` und umfassen nur die Abonnements des Token-Benutzers; Token von Admins beobachten die Zähler anderer Benutzer nur mit `usage:admin`                                                                                                                                                                       |
| Projekt-Socket               | `setProject` benötigt `projects:read`; Token von Admins benötigen für Projekte anderer Benutzer `projects:admin`. Board-Ereignisse benötigen den Ressourcen-Scope (`tickets`, `milestones`, `time_entries`, `projects`): `:read` für eigene Projekte, `:admin` für fremde                                                                                                                           |
| Lager-Socket                 | `subscribeInventory` benötigt `websocket:inventory:read` und `inventory:admin`; jedes Lagerereignis benötigt `inventory:admin`                                                                                                                                                                                                                                                                      |
| Socket der Aufgabenzentrale  | `socket/action-center` lehnt Maschinen-Token (PATs, App-Token) und den statischen API-Schlüssel ab; verwenden Sie stattdessen `GET /admin/billing/action-center` mit `action_center:admin`                                                                                                                                                                                                          |
| Benachrichtigungs-Socket     | `socket/notifications` (`NOTIFICATIONS_WEBSOCKET_NAMESPACE`) überträgt die Live-Benachrichtigungen der Console (Toasts und Benachrichtigungszentrale) und lehnt Maschinen-Token (PATs, App-Token), den statischen API-Schlüssel und gesperrte Konten ab; für Maschinen sind Webhooks die Alternative, der gespeicherte Verlauf ist über `GET /in-app-notifications` mit `notifications:read` lesbar |
| Nicht aufgeführte Ereignisse | Eingehend abgelehnt (`error`) und ausgehend nie zugestellt                                                                                                                                                                                                                                                                                                                                          |
| Laufende Prüfungen           | Jedes eingehende Ereignis validiert den Token erneut wie ein REST-Request (Widerruf, Scope-Änderung, Sperrung, Herabstufung, App-Autorisierung); Sockets, die nur empfangen, werden alle `SOCKET_MACHINE_SESSION_REVALIDATE_MS` (Standard 60 s) erneut geprüft. Schlägt die Prüfung fehl oder läuft das JWT ab, wird der Socket geschlossen; verbinden Sie sich mit einem neuen Token erneut        |

Die Scope-Zuordnungen je Ereignis liegen in `billing-websocket.scopes.ts` (Produkt) und bauen auf den gemeinsamen Helpern in `@forepath/identity/backend` auf.

### Apps (Autorisierung von Drittanbietern; Modi users, oidc und saml)

Admins können **Apps** registrieren: externe Anwendungen, die im Namen von Benutzern handeln, nachdem diese sie autorisiert haben (ähnlich wie OAuth-Apps bei GitHub). Apps verwenden den [PAT-Scope-Katalog](#scope-modell). **Nicht verfügbar**, wenn `AUTHENTICATION_METHOD=api-key` oder `mtls` gesetzt ist.

| Thema                   | Verhalten                                                                                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verwaltung              | Seite **Apps** der Konsole (`/apps`, Admin, nur in einer interaktiven Sitzung): Name, Beschreibung, Rückkehr-URL, Scopes. Die App-ID ist die UUID des Eintrags; das App-Secret (`fp_aps_…`) wird einmal angezeigt und nur als bcrypt-Hash gespeichert                |
| Rückkehr-URL            | Absolute `https`-URL (`http` nur für `localhost` / `127.0.0.1`), ohne Zugangsdaten, ohne Fragment. Weiterleitungen gehen immer nur an die registrierte URL (keine vom Aufrufer übergebene Redirect-URI)                                                              |
| Freigabeseite           | `/authorize?app_id=<uuid>&state=<opaque>[&code_challenge=<S256>&code_challenge_method=S256]`; zeigt bei Bedarf zuerst die Anmeldemaske, dann App-Name, Beschreibung und Scopes                                                                                       |
| Scope-Obergrenze        | Ein Benutzer gewährt von den angeforderten Scopes nur die, die seine eigene Rolle gewähren darf (`:admin`-Scopes nur Admins und Manager); der Rest wird als „nicht gewährt“ angezeigt. Die Obergrenze wird bei jedem Request erneut angewendet                       |
| Zweiter Faktor          | Die Freigabe einer neuen (oder geänderten) Autorisierung erfordert die 2FA des Benutzers: Code der Authenticator-App oder ein per E-Mail gesendeter Code, wenn E-Mail-2FA aktiviert oder erzwungen ist. OIDC- und SAML-Konten verlassen sich auf die MFA des IdP     |
| Zustimmung überspringen | Eine bestehende, aktuelle Autorisierung leitet sofort mit einem neuen Code zurück (ohne Zustimmung, ohne 2FA)                                                                                                                                                        |
| Weiterleitung           | Freigegeben: `status=approved&app_id&code&state`. Abgelehnt: `status=denied&error=access_denied&error_description&state`. Kein gewährbarer Scope: `status=error&error=invalid_scope`                                                                                 |
| Token-Austausch         | `POST /auth/apps/token` (öffentlich, mit Rate Limit, Server-zu-Server) mit `app_id`, `app_secret` und entweder dem `code` (+ `code_verifier`) oder einem `refresh_token`; liefert ein Access-JWT (1 h) und einen Refresh Token                                       |
| Gültigkeitsdauer        | Autorisierungen laufen nie ab. Codes sind nur einmal verwendbar (10 min); Refresh Tokens werden bei jeder Verwendung rotiert. Die erneute Verwendung eines Codes oder eines alten Refresh Tokens widerruft die betroffene Sitzung                                    |
| Access Tokens           | JWT mit `amr: ["pat", "app"]`, `scopes`, `appId`, `appSessionId`. Wird genau wie PAT-JWTs behandelt: Fail-closed über `@RequireScopes`, keine nur interaktiven Routen (Token-/App-Verwaltung, 2FA, Passwort), [WebSockets](#websockets) nur mit `websocket:*`-Scopes |
| Laufende Prüfungen      | Jeder Request prüft Sitzung, Autorisierung, App, Benutzer (gesperrt, unbestätigt, Mandant, Token-Version) und die effektiven Scopes erneut; jede Abweichung führt zur Ablehnung des Tokens, sodass die App ihn erneuert                                              |
| Erneute Autorisierung   | Erhält die App einen Scope (oder kann der Benutzer inzwischen mehr gewähren), behalten Token die bisher zugestimmten Scopes, und die Token-Antwort setzt `reauthorization_required: true`; die Freigabeseite fragt erneut                                            |
| Widerruf                | Admins widerrufen eine oder alle Autorisierungen einer App; Benutzer widerrufen ihre eigenen unter **Autorisierte Apps** (`/settings/apps`). Ein Widerruf beendet alle Sitzungen und erzwingt beim nächsten Mal den vollständigen Zustimmungsablauf                  |

Effektive Scopes eines App-Tokens = zugestimmte Scopes ∩ aktuelle Scopes der App ∩ Scopes, die die aktuelle Rolle des Benutzers gewähren darf. Das Entfernen eines Scopes aus der App oder die Herabstufung des Benutzers wirkt sofort; das Hinzufügen eines Scopes erfordert eine erneute Autorisierung.

Beispiel für einen Token-Austausch:

```bash
curl -X POST https://<host>/api/auth/apps/token \
  -H 'Content-Type: application/json' \
  -d '{"grant_type":"authorization_code","app_id":"<app id>","app_secret":"fp_aps_…","code":"fp_apc_…"}'
# → { "access_token": "…", "token_type": "Bearer", "expires_in": 3600, "refresh_token": "fp_apr_…",
#     "scope": "tickets:read", "scopes": ["tickets:read"], "reauthorization_required": false, "user": { … } }
```

## Konsolenmodi (Benutzer und Admin)

Die Seitenleiste der Konsole hat zwei Modi. Der Modus **Benutzer** listet die Kundenseiten auf (Dashboard, Bestellungen, Aktionen, Angebote, Abrechnung, Dokumente, Projekte); die Bereiche der Add-ons des Benutzers (dynamische Add-on-Einträge, siehe [Add-ons: Navigationseinträge](./addons.md#navigationseinträge)) stehen nicht in der Seitenleiste, sondern im Tab **Module** des Dashboards neben **Dienste** (die Tabs erscheinen nur, solange mindestens ein Add-on einen Bereich liefert; auf Service- und Add-on-Seiten ist **Bestellungen** hervorgehoben); der Modus **Admin** zeigt das **Dashboard** direkt an und gruppiert die übrigen Administrationsseiten in Bereiche. Jeder Bereich ist ein Eintrag, der ein Popover mit seinen Seiten öffnet: **Vertrieb** (Kunden, Abonnements, Waren, Nachbestellungen, Angebote, Aktionen), **Finanzen** (Abrechnung, Mahnwesen, Kostenstellen, Wechselkurse, dazu Buchhaltung und DATEV, wenn aktiviert), **Betrieb** (Projekte, Lieferanten, Lager, Sendungen, Fahrzeuge, Dateien, Spooler), **Katalog** (Tarife, Anbieter, Konfigurationen, Add-ons, Zähler), **Personal** (Mitarbeitende; nur Admins), **Erweiterungen** (Seiten installierter Erweiterungen und die Admin-Bereiche von Add-on-Modulen; ausgeblendet, solange leer) und **System** (Benutzer, Apps, Webhooks, Updates, Einstellungen; Manager sehen Apps und Einstellungen nicht). Ein Bereichseintrag ist hervorgehoben, solange eine seiner Seiten geöffnet ist, und trägt das Updates-Badge seiner Seiten; ein Bereich mit nur einer sichtbaren Seite zeigt diese Seite direkt an. Admins und Manager wechseln über den Eintrag **Modus** unten in der Seitenleiste (ein Popover mit _Benutzer_ und _Admin_, der aktive Modus ist markiert); normale Benutzer haben nur den Benutzermodus und sehen keinen Eintrag „Modus“. Der Eintrag „Modus“ hat eine leichte Primärfärbung, die in beiden Modi gleich aussieht. Einträge der Seitenleiste und des Popovers zeigen ihr Symbol mit der Beschriftung daneben; die Seitenleiste startet auf die Symbole eingeklappt, und der Umschalter unten klappt sie aus oder ein (die Wahl merkt sich der Browser). Auf kleinen Bildschirmen zeigt die Seitenleiste nur die Symbole, und der Umschalter klappt sie über der Seite aus.

- Ein Wechsel öffnet die Startseite des gewählten Modus: im Benutzermodus die Kundenübersicht (`/dashboard`), im Admin-Modus die Admin-Übersicht (`/administration/overview`). Das Logo führt zur Startseite des aktuellen Modus.
- Der Modus folgt der Seite: Administrationsseiten wechseln in den Admin-Modus, die übrigen Seiten in den Benutzermodus; die Kontoseiten (Sicherheit, Token, Apps) behalten den aktuellen Modus bei.
- Nach der Anmeldung (sowie für `/` oder unbekannte URLs) öffnet die Konsole die Startseite des höchsten verfügbaren Modus: die Admin-Übersicht für Admins und Manager, sonst die Kundenübersicht (`/dashboard`).
- Deep Links haben Vorrang: Eine im abgemeldeten Zustand angeforderte Seite öffnet sich nach der Anmeldung (Anmeldungen per Passwort, API-Schlüssel und mTLS kehren nur zu Pfaden derselben App zurück; OIDC und SAML kehren über den Identity Provider zurück), und der Modus folgt dieser Seite.

## Ablauf der Benutzerauthentifizierung

### Registrierung

1. Der Benutzer registriert sich mit E-Mail-Adresse und Passwort
2. Das System prüft, ob die Registrierung aktiviert ist (`DISABLE_SIGNUP`)
3. Ist die Registrierung deaktiviert, liefert sie 503 Service Unavailable
4. Ist sie aktiviert, wird das Benutzerkonto im aktuellen Mandanten (aus `X-Tenant`) angelegt:
   - Erster Benutzer im Mandanten: automatisch bestätigt und mit Admin-Rolle versehen
   - Weitere Benutzer: erhalten einen Bestätigungscode per E-Mail (Zustellung über eine Queue; siehe [E-Mail-Benachrichtigungen](./email-notifications.md)); Admins können diesen Schritt überspringen, siehe [Bestätigung durch Admins](#bestätigung-durch-admins)

### E-Mail-Bestätigung

1. Der Benutzer erhält einen Bestätigungscode per E-Mail
2. Der Benutzer gibt E-Mail-Adresse und Code auf der Bestätigungsseite ein
3. Das System prüft den Code und verbraucht ihn atomar (nur eine von mehreren gleichzeitigen Bestätigungen kann erfolgreich sein)
4. Der Benutzer kann sich anmelden

Wurde die Bestätigungsseite geschlossen, bevor der Code eingegeben wurde, erklärt die Bestätigungs-E-Mail, wie es weitergeht: Melden Sie sich erneut mit derselben E-Mail-Adresse an (die App kehrt zur Bestätigungsseite zurück), oder öffnen Sie `/confirm-email` und geben Sie E-Mail-Adresse und Code manuell ein.

#### Bestätigung durch Admins

Admins können Konten ohne den Ablauf mit per E-Mail gesendetem Code anlegen oder ihre E-Mail-Adresse ändern, z. B. für Benutzer, die stellvertretend verwaltet werden und sich noch nicht anmelden:

- `POST /users` und `POST /users/{id}` akzeptieren `emailConfirmed` (Standard `false`): Die E-Mail-Adresse wird sofort bestätigt, und es wird keine Bestätigungs-E-Mail gesendet
- Sie akzeptieren außerdem `sendConfirmationEmail` (Standard `true`): Mit `false` bleibt das Konto unbestätigt, und es wird kein Code gesendet oder gespeichert
- Beim Ändern gelten beide Optionen nur, wenn sich die E-Mail-Adresse ändert
- `POST /users/{id}/confirm-email` bestätigt eine unbestätigte E-Mail-Adresse ohne Code und verwirft einen ausstehenden Code (idempotent)
- Die Benutzerverwaltung bietet diese Optionen als Checkboxen in den Dialogen zum Anlegen und Bearbeiten sowie als Zeilen- oder Massenaktion **E-Mail bestätigen** an
- Die öffentliche Registrierung (`POST /auth/register`) akzeptiert diese Optionen nicht; ohne sie gilt das Standardverhalten

Kunden- und Lieferantenprofile haben keine eigene E-Mail-Prüfung (nur die Prüfung der USt-IdNr.), daher muss dort nichts bestätigt werden.

### Anmeldung

1. Der Benutzer gibt E-Mail-Adresse und Passwort ein
2. Das System prüft die Zugangsdaten und den Mandantenbereich
3. Das System prüft die E-Mail-Bestätigung und den Sperrstatus des Kontos
4. Ein JWT-Access-Token wird ausgestellt; die Konsole hält ihn nur im Arbeitsspeicher (nie im Web Storage) und erneuert ihn über ein `HttpOnly`-Refresh-Cookie (Desktop-Konsolen: `X-Session-Transport: body` und vom Betriebssystem geschützter Speicher). Der für die Erneuerung benötigte CSRF-Token liegt in `localStorage` (`fp-session-csrf`); allein ist er kein Berechtigungsnachweis. Tabs teilen neue Access Tokens und Abmeldungen über einen `BroadcastChannel` und serialisieren Erneuerungen mit einem Web Lock. Während der 2FA bei der Anmeldung bleibt das Passwort nur im Arbeitsspeicher (nach einem Neuladen ist eine erneute Anmeldung erforderlich)
5. Der Token wird in nachfolgenden HTTP- und WebSocket-Requests mitgesendet

Sind die Zugangsdaten gültig, die E-Mail-Adresse aber noch nicht bestätigt, liefert die Anmeldung `401` mit dem Code `EMAIL_NOT_CONFIRMED`, und das Frontend leitet mit vorausgefüllter E-Mail-Adresse zu `/confirm-email` weiter.

### Passwort zurücksetzen

1. Der Benutzer fordert mit seiner E-Mail-Adresse das Zurücksetzen des Passworts an
2. Das System sendet einen 6-stelligen alphanumerischen Rücksetzcode per E-Mail
3. Der Benutzer gibt E-Mail-Adresse, Code und neues Passwort ein
4. Das System prüft den Code und verbraucht ihn atomar, während es das Passwort ändert (nur eines von mehreren gleichzeitigen Zurücksetzen kann erfolgreich sein)

## Registrierung deaktivieren

Bei `DISABLE_SIGNUP=true`:

- `POST /auth/register` liefert 503 mit der Meldung „Signup is disabled“
- Das Anlegen von Benutzern durch Admins über `POST /users` bleibt möglich
- Die Billing Console blendet „Konto erstellen“ aus und leitet `/register` zur Anmeldung weiter

Die Laufzeitkonfiguration des Frontends sollte `authentication.disableSignup` passend zum Backend setzen.

## Benutzerrollen

### Admin-Rolle

- Voller Zugriff auf die Admin-Routen der Abrechnung unter `/admin/billing/*`
- Benutzerverwaltung (anlegen, lesen, ändern, löschen, sperren, entsperren)
- Verwaltung von Servicetypen und Tarifen
- Verwaltung manueller Rechnungen und von Kundenprofilen

### Manager-Rolle

Manager nutzen die Administrationskonsole und die API wie Admins, mit sechs Ausnahmen, die Admins vorbehalten bleiben:

- Mandanten- und globale Einstellungen (`/administration/settings`, `/api/admin/billing/settings`)
- Mitarbeiterprofile (`/administration/employee-profiles`, `/api/admin/billing/employee-profiles`); Manager können nur ihre eigene Mitarbeiternummer lesen
- interne Kosten aus Kostensätzen der Mitarbeitenden: Statistikrouten, die Managern offenstehen (Projekte, Admin-Übersicht, Fuhrpark, Kostenstellen), liefern für Manager die Felder für Personalkosten, Marge und Fahrerzeitkosten als `null`
- Verwaltung der Identity-Apps (`/apps`)
- das Veröffentlichen von Dokumentvorlagen und Bausteinen sowie die Signaturschlüssel für Dokumente (`/api/admin/billing/signing-keys`: auflisten, Plattformschlüssel rotieren, Stammzertifikate herunterladen); Manager verwalten Entwürfe und senden Dokumente (siehe [Dokumente und E-Signaturen](./documents-and-signatures.md#rollen-und-berechtigungen))
- die Konten von Managern und Admins: Manager sehen in der Benutzerverwaltung jedes Konto, können aber nur normale Benutzer anlegen und nur normale Benutzer bearbeiten, sperren, entsperren, überall abmelden, bestätigen, deren 2FA zurücksetzen, löschen oder deren Token widerrufen. Sie können weder die Manager- noch die Admin-Rolle vergeben (die API antwortet mit `403`)

Managern können `:admin`-PAT-Scopes gewährt werden; reine Admin-Routen bleiben ihnen unabhängig von den Scopes verschlossen. Nur Admins können die Manager-Rolle zuweisen.

**Abrechnungsbefugnis über alle Kundenkonten.** Die obige Einschränkung betrifft nur Identity-Konten. In der Abrechnung handeln Manager bei jedem Kundendatensatz des Mandanten genau wie Admins: Abonnements, Nachbestellungen, Rechnungen, Gutschriften, Zahlungen, Mahnwesen und Inkasso, Angebote, Projekte, Sperrungen und Abrechnungsprofile der Kunden. Das schließt die Kundendatensätze von Admin-Benutzern ein: Ein Admin besitzt Abrechnungsdatensätze nur als Kunde (Bestellungen, Rechnungen und Profil auf den Kundenseiten), und die Administrationsseiten, die Admins und Manager gleichermaßen nutzen, verwalten alle Kunden, Admins eingeschlossen. Vergeben Sie die Manager-Rolle nur an Personen, denen Sie die gesamte Kundenabrechnung des Mandanten anvertrauen.

### Benutzerrolle

- Standardzugriff für Kunden: Abonnements, Rechnungen, Kundenprofil
- Kein Zugriff auf Admin-Routen
- Kann das eigene Passwort ändern und das eigene Profil aktualisieren

## Sicherheitsfunktionen

### Passwortsicherheit

- Passwörter werden mit bcrypt gehasht
- Eine Mindestlänge für Passwörter wird erzwungen
- Bei der Registrierung ist eine Passwortbestätigung erforderlich

### Token-Sicherheit

- Interaktive Access Tokens laufen nach 15 Minuten ab und werden über die Refresh-Sitzung erneuert (siehe [Sitzungsmodell](#sitzungsmodell-modi-users-und-saml))
- Token enthalten Benutzer-ID, E-Mail-Adresse, Rolle und einen Claim für die Token-Version (`tv`)
- Jeder Request prüft, dass der Benutzer noch existiert, nicht gesperrt ist und die Token-Version des JWT mit `token_version` in der Datenbank übereinstimmt
- **Abmeldung** (`POST /auth/logout`) widerruft standardmäßig die aktuelle JWT-Sitzung; das optionale `invalidateAllSessions: true` beendet jede Sitzung
- **Passwortänderung** erhöht `token_version`, beendet jede andere Sitzung und jede App-Sitzung und stellt die aktuelle Sitzung neu aus; persönliche Zugriffstoken bleiben gültig
- **Zurücksetzen des Passworts** und **Sperrung durch einen Admin** beenden jede Sitzung, jede App-Sitzung und jeden persönlichen Zugriffstoken; **Passwortänderungen durch Admins** beenden Sitzungen und App-Sitzungen
- OIDC-Modus: Der Lebenszyklus der Sitzung wird vom IdP verwaltet (mit `OIDC_TOKEN_VALIDATION=ONLINE` funktionieren widerrufene IdP-Sitzungen sofort nicht mehr)
- Der SAML-Modus stellt dasselbe Sitzungs-JWT aus wie der Benutzermodus (`amr: ["saml"]`), sodass Abmeldung, Token-Version und Widerruf gelten
- OIDC- und SAML-Modus wenden dieselbe Sperrprüfung gegen den verknüpften lokalen Benutzereintrag an
- Der HTTP-Interceptor der SPA löst bei 401 mit sitzungsbeendenden Meldungen die Abmeldung aus

### Sitzungsmodell (Modi users und saml)

Interaktive Anmeldungen (Passwortanmeldung, SAML-Code-Austausch) starten eine **Sitzung**: einen Eintrag in `identity_refresh_sessions`, dessen ID die Sitzungs-ID ist. Die Antworten von `POST /auth/login`, `POST /auth/saml/token`, `POST /auth/refresh` und den Routen, die die Sitzung neu ausstellen (Passwort ändern, TOTP bestätigen / deaktivieren, E-Mail-2FA deaktivieren), enthalten:

| Feld                 | Beschreibung                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `access_token`       | HS256-JWT, 15 Minuten, mit `iss` / `aud` und `sid` (Sitzungs-ID). Nur im Arbeitsspeicher halten                      |
| `expires_in`         | Lebensdauer des Access Tokens in Sekunden (`900`)                                                                    |
| `csrf_token`         | An die Sitzung gebunden; beim Cookie-Transport als `X-CSRF-Token` an `POST /auth/refresh` senden                     |
| `refresh_token`      | Nur beim Body-Transport (Request-Header `X-Session-Transport: body`, von den Desktop-Konsolen verwendet)             |
| `refresh_expires_in` | Nur beim Body-Transport: Sekunden bis zum absoluten Ablauf der Sitzung                                               |
| `user`, `message`    | Wie bisher (Anmeldung / SAML / Erneuerung liefern `user`; Routen, die die Sitzung neu ausstellen, liefern `message`) |

**Transport des Refresh Tokens**

- **Cookie** (Standard): `Set-Cookie: __Host-fp_session=…; Path=/; Max-Age=<absolute remaining>; HttpOnly; Secure; SameSite=Strict`. Auf reinen HTTP-Hosts außer `localhost` / `127.0.0.1` (lokale Stacks, die über eine LAN-Adresse erreicht werden) heißt das Cookie `fp_session` und hat kein `Secure` (`SameSite=None` fällt dort auf `Lax` zurück); unter HTTPS oder wenn `NODE_ENV` nicht gesetzt bzw. `production` ist, wird es nie verwendet (setzen Sie hinter einem TLS-terminierenden Proxy `TRUST_PROXY`, damit die API HTTPS erkennt). Browser müssen die Auth-Routen mit Credentials aufrufen, und `CORS_ORIGIN` muss die Origins der Konsolen auflisten (CORS antwortet für eine explizite Origin-Liste mit Credentials).
- **Body** (`X-Session-Transport: body`): `refresh_token` im Antwort-Body, kein Cookie; der Client sendet ihn als `{ "refresh_token": "…" }` an `POST /auth/refresh`. Die Desktop-Konsolen halten ihn in einem vom Betriebssystem geschützten Speicher; Browser-Konsolen, deren API Cross-Site ist (anderes Schema oder andere registrierbare Domain, wohin Browser das `SameSite`-Cookie nie senden), halten ihn pro Tab in `sessionStorage` (`fp-session-refresh`). Das Hosting von Konsole und API auf derselben Site (z. B. `console.example.com` + `api.example.com`) behält das stärkere `HttpOnly`-Cookie und ist die empfohlene Topologie.

**`POST /auth/refresh`** (öffentlich, 30 Requests pro Minute und Adresse) rotiert den Refresh Token bei jedem Aufruf (atomares Compare-and-Set):

- Cookie-Transport: Der Request muss einen `Origin` aus der CORS-Erlaubnisliste und den `X-CSRF-Token` der Sitzung enthalten, sonst `403` mit `code: CSRF_INVALID`.
- Der zuletzt wegrotierte Token wird weitere 30 Sekunden akzeptiert (parallele Tabs): Er liefert einen neuen Access Token ohne neuen Refresh Token und ohne `Set-Cookie`. Wird er später, nach Ablauf dieser Kulanzzeit, vorgelegt, gilt das als Diebstahl: Die gesamte Sitzung wird widerrufen (`reuse`).
- `401` mit `code: SESSION_REFRESH_INVALID` (und gelöschtem Cookie), wenn der Token unbekannt, abgelaufen, widerrufen oder wiederverwendet ist oder wenn sich das Konto nicht mehr anmelden darf: gelöschter oder gesperrter Benutzer, anderer Mandant, geänderte Token-Version, Passwortsitzung nach einem Wechsel zu SAML (oder umgekehrt).
- Sitzungen verlängern sich bei jeder Erneuerung um `SESSION_IDLE_TTL` (Standard 7 Tage) und enden spätestens `SESSION_ABSOLUTE_TTL` (Standard 30 Tage) nach der Anmeldung.

**Was Sitzungen beendet**

| Ereignis                                                                                       | Refresh-Sitzungen + Access Tokens | Identity-App-Sitzungen | Persönliche Zugriffstoken |
| ---------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------- | ------------------------- |
| Abmeldung (`POST /auth/logout`)                                                                | nur aktuelle Sitzung              | bleiben                | bleiben                   |
| Überall abmelden (`invalidateAllSessions: true`)                                               | alle                              | alle                   | alle widerrufen           |
| Zurücksetzen des Passworts, Sperrung durch Admin                                               | alle                              | alle                   | alle widerrufen           |
| Überall abmelden durch Admin (`POST /users/{id}/sessions/revoke`)                              | alle                              | alle                   | bleiben                   |
| Passwortänderung (selbst oder durch einen Admin)                                               | alle (aktuelle neu ausgestellt)   | alle                   | bleiben                   |
| Änderung von Authenticator / E-Mail-2FA, Zurücksetzen der Authenticator-App durch Admin        | alle (aktuelle neu ausgestellt)   | bleiben                | bleiben                   |
| Sicherheitsschlüssel hinzugefügt / entfernt, Zurücksetzen der Sicherheitsschlüssel durch Admin | alle (aktuelle neu ausgestellt)   | bleiben                | bleiben                   |

Access Tokens enthalten `sid`: Sobald eine Sitzung widerrufen ist, werden ihre Access Tokens bei HTTP sofort abgewiesen (Abfragen zum Widerruf werden im Prozess bis zu 30 Sekunden gecacht; Widerrufe desselben Prozesses gelten sofort). WebSockets authentifizieren sich einmal beim Handshake; interaktive Sockets werden alle `SOCKET_MACHINE_SESSION_REVALIDATE_MS` erneut geprüft (Standard 60 s: Benutzer gesperrt oder gelöscht, Token-Version, widerrufenes `jti`, widerrufene Sitzung) und geschlossen, wenn die Prüfung fehlschlägt. Sie werden **nicht** allein deshalb geschlossen, weil der 15-Minuten-Access-Token abgelaufen ist; die Konsolen verbinden sich mit einem neuen Token erneut.

**Konfiguration**

| Variable                   | Standard                    | Beschreibung                                                                                                                                         |
| -------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET`               | (erforderlich)              | HS256-Schlüssel; außerhalb von Tests mindestens 32 Zeichen                                                                                           |
| `JWT_ISSUER`               | `forepath`                  | `iss` der von der App signierten JWTs (signiert und erforderlich)                                                                                    |
| `JWT_AUDIENCE`             | `decabill`                  | `aud` der von der App signierten JWTs (signiert und erforderlich). Produkte mit gemeinsamem `JWT_SECRET` müssen unterschiedliche Audiences verwenden |
| `CSRF_SECRET`              | abgeleitet aus `JWT_SECRET` | Schlüssel der CSRF-Token der Sitzung (mindestens 32 Zeichen, wenn gesetzt)                                                                           |
| `SESSION_IDLE_TTL`         | `7d`                        | Gleitende Sitzungsdauer (Sekunden oder `s` / `m` / `h` / `d`)                                                                                        |
| `SESSION_ABSOLUTE_TTL`     | `30d`                       | Maximale Sitzungsdauer ab der Anmeldung                                                                                                              |
| `SESSION_COOKIE_SAMESITE`  | `Strict`                    | `Strict`, `Lax` oder `None` (Cross-Site-Bereitstellungen; erfordert HTTPS)                                                                           |
| `APP_SESSION_ABSOLUTE_TTL` | `90d`                       | Maximale Dauer einer Identity-App-Sitzung ab ihrem Code-Austausch; Erneuerungen verlängern sie nie                                                   |

Token, die vor diesem Sitzungsmodell ausgestellt wurden (7-Tage-JWTs ohne `iss` / `aud`), werden nach dem Upgrade abgelehnt; die Benutzer melden sich einmal neu an.

### Schutz vor Brute-Force-Angriffen

Zusätzlich zu den Rate Limits pro Adresse (Anmeldung, Erneuerung, Registrierung, E-Mail-Bestätigung, Anforderung und Durchführung des Passwort-Zurücksetzens sind pro Client-Adresse begrenzt) hat jedes Konto eigene Fehlerzähler:

- Passwortanmeldung (und die Prüfungen des aktuellen Passworts bei authentifizierten Aktionen), zweiter Faktor (TOTP- und E-Mail-Codes, Assertions von Sicherheitsschlüsseln), Rücksetzcodes für Passwörter und Codes zur E-Mail-Bestätigung werden jeweils nach 5 aufeinanderfolgenden Fehlversuchen gesperrt: 1 Minute, dann 2, 4, … Minuten, höchstens 1 Stunde. Ein Erfolg setzt den Zähler zurück; ein Zurücksetzen des Passworts setzt auch den Passwortzähler zurück. Während der Sperre antwortet die API mit `429`, `code: AUTH_THROTTLED` und `retryAfterSeconds`, ohne den Berechtigungsnachweis zu prüfen
- Unbekannte Konten, falsche Passwörter und externe Konten (OIDC / SAML) antworten nach demselben bcrypt-Aufwand alle mit `Invalid email or password`; gesperrte und unbestätigte Konten werden erst nach einem korrekten Passwort gemeldet. Anfragen zum Zurücksetzen des Passworts antworten für jede Adresse gleich und kosten denselben Hashing-Aufwand. Die Registrierung antwortet bei einer bereits vorhandenen E-Mail-Adresse weiterhin mit `409` (die Konsole verlässt sich darauf)
- E-Mails zum Zurücksetzen des Passworts und für den zweiten Faktor: höchstens eine pro Minute und fünf pro Stunde und Konto; innerhalb des Limits wird nichts Neues gesendet, und der zuvor gesendete Code bleibt gültig
- Codes der Authenticator-App sind nur einmal verwendbar: Der Zeitschritt des zuletzt akzeptierten Codes wird gespeichert, und derselbe oder ein älterer Zeitschritt wird abgelehnt
- Codes zur E-Mail-Bestätigung laufen nach 24 Stunden ab
- Passwörter sind auf 128 Zeichen begrenzt

### Sicherheitsschlüssel und Passkeys (WebAuthn)

Der Benutzermodus bietet drei zweite Faktoren: E-Mail-Codes, eine Authenticator-App (TOTP) und **Sicherheitsschlüssel / Passkeys** nach dem WebAuthn-Standard: Hardwareschlüssel (USB, NFC, Bluetooth), Plattform-Authenticatoren wie Windows Hello und Touch ID sowie synchronisierte Passkeys.

- **Angebotene Faktoren**: die starken Faktoren, die das Konto eingerichtet hat, zuerst Sicherheitsschlüssel, dann die Authenticator-App. Der Benutzer kann auf dem Bestätigungsbildschirm zwischen ihnen wechseln. E-Mail-Codes werden wie bisher nur verwendet, wenn kein starker Faktor eingerichtet ist (standardmäßig erzwungen oder freiwillig aktiviert); Backup-Codes werden zuletzt angeboten (siehe [Backup-Codes](#backup-codes))
- **Mehrere Schlüssel**: bis zu 10 benannte Credentials pro Konto (Sicherheitseinstellungen: hinzufügen, umbenennen, entfernen; Geräteart und letzte Verwendung werden angezeigt)
- **Hinzufügen** erfordert das aktuelle Passwort und, wenn das Konto bereits einen starken Faktor hat, einen aktuellen zweiten Faktor; anschließend erzeugt der Browser das Credential (es wird keine Attestation angefordert). **Entfernen** erfordert das aktuelle Passwort und einen aktuellen zweiten Faktor. Beides beendet die anderen Sitzungen des Benutzers und stellt die aktuelle neu aus
- **Anmeldung und Step-up**: `POST /auth/login` (sowie PAT-Step-ups und App-Autorisierung) ohne Nachweis antwortet mit `401 LOGIN_2FA_REQUIRED` mit `method` (bevorzugt), `methods` und `webauthn` (Request-Optionen für `navigator.credentials.get()`). Der Client antwortet mit `method: "webauthn"` und `webauthn` (der `AuthenticationResponseJSON` des Browsers) oder mit `method: "totp"` und `code`. Ein bloßer `code` ohne `method` wird weiterhin akzeptiert (Authenticator-App, sofern eingerichtet, sonst E-Mail)
- **Challenges** sind zufällig, nur einmal verwendbar, an den Benutzer und den Zweck gebunden (Anmeldung, Step-up, App-Autorisierung, Registrierung) und laufen nach 5 Minuten ab; gespeichert wird nur ihr SHA-256-Hash. Request-Optionen werden erst ausgegeben, nachdem das Passwort geprüft wurde
- **Prüfung**: Origin (`WEBAUTHN_ORIGINS`, Standard `CORS_ORIGIN`) und RP-ID (`WEBAUTHN_RP_ID`, Standard der Hostname des ersten nutzbaren Origins) müssen übereinstimmen; das Credential muss zum Konto gehören; der Signaturzähler wird per Compare-and-Set erhöht, ein rückläufiger Zähler wird abgelehnt (geklonter Authenticator). Fehlschläge zählen zur Sperre des zweiten Faktors
- **Origins**: Nur `https://`-Origins und `http://localhost` (Entwicklung) können WebAuthn nutzen; Origins mit IP-Adresse können keine Relying Party sein. Konsolen auf mehreren Subdomains teilen Credentials, wenn `WEBAUTHN_RP_ID` auf die gemeinsame übergeordnete Domain gesetzt ist
- **Desktop-Apps**: Die Desktop-Konsolen liefern die Oberfläche über `http://127.0.0.1:<port>` aus, was keine Relying Party sein kann; Sicherheitsschlüssel funktionieren daher nur im Web. Die Desktop-Apps verwenden den anderen starken Faktor des Kontos; Konten, deren einziger starker Faktor ein Sicherheitsschlüssel ist, werden in den Sicherheitseinstellungen gewarnt und melden sich über die Web-Konsole an
- **Nicht konfiguriert**: Ohne nutzbaren Origin meldet die API `webauthnAvailable: false` und bietet keine Einrichtung an. Konten, deren einziger starker Faktor ein Sicherheitsschlüssel ist, erhalten dann bei der Anmeldung `503`, statt auf E-Mail-Codes zurückzufallen
- **Externe Identity Provider** (OIDC / SAML): kein lokaler zweiter Faktor, wie bei der Authenticator-App; die MFA liegt beim Identity Provider
- **Zurücksetzen durch Admins**: `DELETE /users/{id}/2fa/webauthn` entfernt alle Sicherheitsschlüssel des Benutzers (Manager: nur bei normalen Benutzern), beendet die Sitzungen des Benutzers und veröffentlicht `user.updated` mit `changed: ["webauthn_reset"]`

### Backup-Codes

Einmal verwendbare **Backup-Codes** melden den Benutzer an (und bestätigen Step-ups), wenn der andere zweite Faktor nicht zur Hand ist, z. B. bei einem verlorenen Telefon oder bei einem Konto, das in einer Desktop-App nur einen Sicherheitsschlüssel hat.

- **Codes**: 10 Codes im Format `XXXXX-XXXXX` (eindeutiges Alphabet ohne `0`/`O`, `1`/`I`), nur als gesalzene scrypt-Hashes gespeichert. Jeder Code funktioniert einmal; neue Codes ersetzen alle früheren
- **Wo**: als letzte Methode (`backup_code`) überall dort angeboten, wo ein zweiter Faktor abgefragt wird (Anmeldung, Step-ups für persönliche Zugriffstoken, Hinzufügen / Entfernen von Sicherheitsschlüsseln, App-Autorisierung, Rotieren der Codes), solange das Konto einen zweiten Faktor und unbenutzte Codes hat. Senden Sie `method: "backup_code"` mit `code` (ein bloßer 10-stelliger `code` wird ebenfalls erkannt). Falsche Codes zählen zur Sperre des zweiten Faktors
- **Erstellen / Rotieren** (`POST /auth/2fa/backup-codes`): das aktuelle Passwort und ein aktueller zweiter Faktor (sonst `401 STEP_UP_REQUIRED` / `STEP_UP_2FA_REQUIRED`). Die Antwort enthält die Codes einmalig; die Konsole zeigt sie mit Kopieren und Herunterladen an und legt sie in keinem Speicher ab
- **Erzwungene 2FA**: Der 2FA-Status meldet `backupCodesSetupRequired`, bis der Benutzer Codes hat. Nach jeder Anmeldung ohne Codes öffnet die Konsole die Seite für Backup-Codes (sobald die reguläre Seite nach der Anmeldung bekannt ist, die das Rückkehrziel bleibt). Der Benutzer erstellt die Codes dort ohne weiteren Nachweis (nur bei einer Sitzung, die jünger als 10 Minuten ist, und nur, wenn das Konto noch keine Codes hat) oder überspringt den Schritt vorerst und nimmt das Risiko in Kauf; in den Sicherheitseinstellungen lassen sie sich jederzeit erstellen
- **Sicherheitseinstellungen**: verbleibende Anzahl (Warnung bei 2 oder weniger), neue Codes nach Bestätigung der Identität erstellen
- **Benachrichtigungen**: eine Sicherheits-E-Mail, wenn ein Code verwendet wurde (mit der Anzahl der verbleibenden), und wenn die Codes ersetzt wurden. Kein Webhook-Ereignis
- **Sicherheitsschlüssel ohne WebAuthn-Konfiguration**: Konten, deren einziger starker Faktor ein Sicherheitsschlüssel ist, können sich weiterhin mit einem Backup-Code anmelden (nie mit E-Mail-Codes)

### Step-up für persönliche Zugriffstoken

Das Anlegen eines persönlichen Zugriffstokens oder das Hinzufügen von Scopes erfordert einen frischen Nachweis des Benutzers:

- Modus **users**: `currentPassword` im Request-Body (fehlt es: `401 STEP_UP_REQUIRED`), dazu der zweite Faktor, wenn das Konto einen hat: `code` (mit `method: totp|email`) oder `webauthn` (mit `method: webauthn`). Ohne ihn antwortet die API mit `401 STEP_UP_2FA_REQUIRED` mit `method`, `methods` und, bei Sicherheitsschlüsseln, `webauthn`-Request-Optionen (ein E-Mail-Code wird wie bei der Anmeldung gesendet); ein falscher Nachweis antwortet mit `401 STEP_UP_2FA_INVALID` und neuen Optionen
- Modus **saml**: Die Anmeldung der aktuellen Sitzung muss jünger als 10 Minuten sein, sonst `401 STEP_UP_REQUIRED` (`method: reauthenticate`): Melden Sie sich erneut an
- Modus **oidc**: kein lokales Step-up (die erneute Authentifizierung liegt beim Identity Provider)

Das Deaktivieren der Authenticator-App erfordert den aktuellen Code und das aktuelle Passwort; das Deaktivieren der E-Mail-2FA erfordert das aktuelle Passwort.

### Rate Limiting

- Authentifizierungsendpunkte haben ein Rate Limit
- Verhindert Brute-Force-Angriffe

## API-Endpunkte

### Authentifizierungsendpunkte (öffentlich)

- `POST /auth/login` – Anmeldung mit E-Mail-Adresse und Passwort (Konsole; PATs werden abgelehnt)
- `POST /auth/token` – Persönlichen Zugriffstoken gegen ein Maschinen-JWT tauschen (`amr: pat`)
- `POST /auth/register` – Neuen Benutzer registrieren (503 bei deaktivierter Registrierung)
- `POST /auth/confirm-email` – E-Mail-Adresse mit Code bestätigen
- `POST /auth/request-password-reset` – Zurücksetzen des Passworts anfordern
- `POST /auth/reset-password` – Passwort mit Code zurücksetzen
- `POST /auth/change-password` – Passwort ändern (authentifiziert; stellt die Sitzung neu aus)
- `POST /auth/refresh` – Refresh Token rotieren, neuer Access Token (Authentifizierung users und saml; Cookie + `X-CSRF-Token` oder Body-Transport)
- `GET /auth/2fa` – Status des zweiten Faktors (`methods`, `totpEnabled`, `webauthnEnabled`, `webauthnAvailable`, `backupCodesRemaining`, `backupCodesSetupRequired`, …; Passwortsitzung)
- `POST /auth/2fa/backup-codes` – Backup-Codes erstellen oder rotieren (liefert sie einmalig; `currentPassword` und ein zweiter Faktor, außer für die ersten Codes direkt nach der Anmeldung)
- `GET /auth/2fa/webauthn/credentials` – Eigene Sicherheitsschlüssel auflisten (Passwortsitzung)
- `POST /auth/2fa/webauthn/registration/options` – Optionen zum Erzeugen eines neuen Sicherheitsschlüssels (`currentPassword`, dazu der zweite Faktor, wenn ein starker vorhanden ist; Passwortsitzung)
- `POST /auth/2fa/webauthn/registration` – Neuen Sicherheitsschlüssel speichern (`name`, `response`; stellt die Sitzung neu aus)
- `PATCH /auth/2fa/webauthn/credentials/{id}` – Sicherheitsschlüssel umbenennen
- `DELETE /auth/2fa/webauthn/credentials/{id}` – Sicherheitsschlüssel entfernen (`currentPassword` und ein zweiter Faktor; stellt die Sitzung neu aus)
- `POST /auth/logout` – Abmelden: widerruft die aktuelle Sitzung und löscht das Refresh-Cookie; `invalidateAllSessions: true` beendet jede Sitzung, jede App-Sitzung und jeden PAT (Authentifizierung users und saml)

### SAML-Endpunkte (öffentlich, nur im saml-Modus)

- `GET /auth/saml/login` – Anmeldung starten (`code_challenge`, `redirect`); leitet zum IdP weiter
- `POST /auth/saml/acs` – Assertion Consumer Service; leitet mit einem Einmalcode zum Callback der Konsole weiter
- `POST /auth/saml/token` – `{ code, codeVerifier }` gegen eine Sitzung einlösen (dieselbe Antwort und derselbe Refresh-Transport wie bei der Anmeldung)
- `GET /auth/saml/metadata` – SP-Metadaten als XML

### Endpunkte für persönliche Zugriffstoken (Passwortsitzung)

- `GET /auth/token-scopes` – Für den aktuellen Benutzer gewährbare Scopes
- `GET /auth/tokens` – Eigene Token auflisten
- `POST /auth/tokens` – Token anlegen (Klartext wird einmalig geliefert; Step-up erforderlich)
- `PATCH /auth/tokens/{id}` – Name und Scopes eines eigenen Tokens ändern (Secret unverändert)
- `DELETE /auth/tokens/{id}` – Eigenen Token widerrufen
- `GET /users/{userId}/tokens` – Token eines Benutzers auflisten (Admin)
- `DELETE /users/{userId}/tokens/{tokenId}` – Token eines Benutzers widerrufen (Admin)

### App-Endpunkte

| Methode  | Pfad                         | Authentifizierung            | Zweck                                                      |
| -------- | ---------------------------- | ---------------------------- | ---------------------------------------------------------- |
| `POST`   | `/auth/apps/token`           | Öffentlich (App-ID + Secret) | Code / Refresh Token gegen einen Access Token tauschen     |
| `GET`    | `/auth/apps/authorize`       | Interaktive Sitzung          | Daten der Freigabeseite                                    |
| `POST`   | `/auth/apps/authorize`       | Interaktive Sitzung (+ 2FA)  | Freigeben oder ablehnen; liefert die Weiterleitung zur App |
| `GET`    | `/auth/apps/grants`          | Interaktive Sitzung          | Eigene autorisierte Apps                                   |
| `DELETE` | `/auth/apps/grants/:grantId` | Interaktive Sitzung          | Eigene Autorisierung widerrufen                            |
| `GET`    | `/apps`                      | Admin, interaktive Sitzung   | Apps auflisten                                             |
| `POST`   | `/apps`                      | Admin, interaktive Sitzung   | App anlegen (Secret wird einmalig geliefert)               |
| `PATCH`  | `/apps/:id`                  | Admin, interaktive Sitzung   | App ändern                                                 |
| `DELETE` | `/apps/:id`                  | Admin, interaktive Sitzung   | App mit allen Autorisierungen löschen                      |
| `POST`   | `/apps/:id/secret`           | Admin, interaktive Sitzung   | Secret neu erzeugen (wird einmalig geliefert)              |
| `GET`    | `/apps/:id/grants`           | Admin, interaktive Sitzung   | Autorisierungen der Benutzer auflisten                     |
| `DELETE` | `/apps/:id/grants`           | Admin, interaktive Sitzung   | Alle Autorisierungen widerrufen                            |
| `DELETE` | `/apps/:id/grants/:grantId`  | Admin, interaktive Sitzung   | Eine Autorisierung widerrufen                              |

### Endpunkte der Benutzerverwaltung (nur Admins)

- `GET /users` – Benutzer auflisten
- `POST /users` – Benutzer anlegen
- `GET /users/{id}` – Benutzer abrufen
- `POST /users/{id}` – Benutzer ändern
- `DELETE /users/{id}` – Benutzer löschen
- `POST /users/{id}/lock` – Benutzerkonto sperren
- `POST /users/{id}/unlock` – Benutzerkonto entsperren
- `POST /users/{id}/sessions/revoke` – Benutzer überall abmelden: beendet alle interaktiven Sitzungen und App-Sitzungen (persönliche Zugriffstoken bleiben gültig); nicht für das eigene Konto, Manager nur für normale Benutzer; veröffentlicht `user.updated` mit `changed: ["sessions_revoked"]`
- `POST /users/{id}/confirm-email` – E-Mail-Adresse des Benutzers ohne Code bestätigen
- `DELETE /users/{id}/2fa/totp` – Authenticator-App des Benutzers entfernen
- `DELETE /users/{id}/2fa/webauthn` – Alle Sicherheitsschlüssel und Passkeys des Benutzers entfernen

Diese Routen erfordern den Scope `users:admin`. **Löschen eines Kontos, auf das die Abrechnung verweist.** `DELETE /users/{id}` antwortet mit `409`, solange Rechnungen oder Abonnements des Kontos existieren; die Antwort enthält `blockers` (`{ "invoices": n, "subscriptions": n }`); weder das Konto noch seine Profile werden gelöscht. Die Detailseiten der Kunden- und Mitarbeiterprofile in der Billing Console bieten diese Aktionen für das Konto des Profils an (siehe [Kundenprofile](./customer-profiles.md#kontoaktionen)).

Request- und Response-Schemas finden Sie in der [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Diagramm des Authentifizierungsablaufs

```mermaid
flowchart TB
    subgraph AUTH["Authentifizierungsverfahren"]
        direction TB
        AUTH_METHOD["Umgebungsvariable AUTHENTICATION_METHOD"]
        AUTH_METHOD --> API_KEY["api-key"]
        AUTH_METHOD --> MTLS["mtls"]
        AUTH_METHOD --> OIDC["oidc"]
        AUTH_METHOD --> SAML["saml"]
        AUTH_METHOD --> USERS["users"]
    end

    subgraph API_KEY_FLOW["Ablauf mit API-Schlüssel"]
        API_KEY --> AK1["STATIC_API_KEY erforderlich"]
        AK1 --> AK2["Header Authorization: Bearer oder ApiKey"]
        AK2 --> AK3["Admin-Rechte auf den Admin-Routen der Abrechnung"]
        AK2 --> AK4["Kein WebSocket-Benutzer-Stream für das Dashboard"]
    end

    subgraph MTLS_FLOW["Ablauf mit mTLS"]
        MTLS --> MT1["MTLS_CA_CERT erforderlich"]
        MT1 --> MT2["TLS-Client-Zertifikat oder Authorization: Certificate &lt;assertion&gt;"]
        MT2 --> AK3
    end

    subgraph OIDC_FLOW["Ablauf mit OIDC"]
        OIDC --> KC1["Access Token geprüft (JWKS / Introspection)"]
        KC1 --> KC2["Identität mit Tabelle users verknüpft"]
        KC2 --> KC3["Erster Benutzer = Admin, übrige = Benutzer"]
        KC2 --> KC4["tenant_id pro Request erzwungen"]
    end

    subgraph SAML_FLOW["Ablauf mit SAML"]
        SAML --> SF1["Signierte Assertion an /auth/saml/acs"]
        SF1 --> SF2["Einmalcode + PKCE-Austausch"]
        SF2 --> SF3["Sitzungs-JWT (amr: saml)"]
        SF1 --> KC2
    end

    subgraph USERS_FLOW["Ablauf im Benutzermodus"]
        USERS --> UF1["JWT-basierte Authentifizierung"]
        UF1 --> UF2["Registrieren / Anmelden / E-Mail bestätigen"]
        UF2 --> UF3["DISABLE_SIGNUP: Registrierung liefert 503"]
        UF2 --> UF4["Erster Benutzer im Mandanten = Admin"]
        UF4 --> UF5["Verwaltung und Sperren/Entsperren durch Admins"]
    end
```

## Migration von `keycloak`

Das Verfahren `keycloak` wurde durch das Provider-unabhängige Verfahren `oidc` ersetzt (Keycloak bleibt ein unterstützter OIDC- und SAML-Identity-Provider). `AUTHENTICATION_METHOD=keycloak` schlägt jetzt beim Start fehl.

| Vorher                                                         | Nachher                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `AUTHENTICATION_METHOD=keycloak`                               | `AUTHENTICATION_METHOD=oidc`                                                         |
| `KEYCLOAK_AUTH_SERVER_URL` + `KEYCLOAK_REALM`                  | `OIDC_ISSUER=<KEYCLOAK_AUTH_SERVER_URL>/realms/<realm>`                              |
| `KEYCLOAK_CLIENT_ID` / `KEYCLOAK_CLIENT_SECRET`                | `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET`                                              |
| `KEYCLOAK_TOKEN_VALIDATION`                                    | `OIDC_TOKEN_VALIDATION` (`ONLINE` / `OFFLINE`; `NONE` wurde entfernt)                |
| `KEYCLOAK_SERVER_URL`                                          | entfernt (verwenden Sie `OIDC_DISCOVERY_URL`, wenn die API eine andere URL benötigt) |
| Konsole `{ type: 'keycloak', authServerUrl, realm, clientId }` | `{ type: 'oidc', issuer, clientId }`                                                 |

Datenbankmigrationen benennen `users.keycloak_sub` in `external_subject` mit `external_provider = 'oidc'` um, sodass verknüpfte Benutzer ihre Konten behalten (der Keycloak-`sub` bleibt unverändert).

## Weiterführende Dokumentation

- **[Mandantenfähigkeit](./multi-tenancy.md)**: Mandanten-Header und Geltungsbereich des API-Schlüssels
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)**: Referenz der Umgebungsvariablen
- **[Sicherheit (akzeptierte Risiken)](../security/accepted-risks.md)**: Einträge zu Authentifizierung und Mandantenbereich
- **[Backend Billing Manager](../applications/backend-billing-manager.md)**: Implementierung der Authentifizierung im Backend
- **[Frontend Billing Console](../applications/frontend-billing-console.md)**: Authentifizierungsoberfläche im Frontend

---

_Detaillierte API-Spezifikationen finden Sie in der [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)._
