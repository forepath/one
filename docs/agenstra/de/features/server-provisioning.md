<!-- nav: Server-Bereitstellung -->

# Server-Bereitstellung

Automatisierte Bereitstellung von Cloud-Servern mit Docker und Agent-Manager. Unterstützt Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure und dataforest.

## Übersicht

Mit der Server-Bereitstellung können Sie automatisch:

1. eine Cloud-Serverinstanz erstellen
2. Docker CE installieren (und, wo unterstützt, die gVisor-Runtimes für [Sandbox-Umgebungen](./container-isolation.md), dazu die KVM-Runtimes, wenn der Server `/dev/kvm` bereitstellt)
3. PostgreSQL- und Agent-Manager-Container bereitstellen
4. Authentifizierung, Git-Repositorys und Agenteneinstellungen konfigurieren
5. eine Client-Entität im Controller anlegen

## Unterstützte Provider

Ein eingebauter Provider ist verfügbar, sobald seine Zugangsdaten vollständig sind, als Umgebungsvariablen oder in den Einstellungen der Konsole (kein Neustart nötig). Provider ohne vollständige Zugangsdaten werden nicht aufgeführt, Anfragen dafür werden abgelehnt. Weitere Cloud-Backends lassen sich zur Laufzeit über [Dynamische Provider-Plugins](./dynamic-provider-plugins.md) (`DYNAMIC_PROVISIONING_PROVIDERS`) hinzufügen.

Alle eingebauten Provider verhalten sich gleich: Agenstra wartet bis zu 10 Minuten, bis ein neuer Server bereit ist. Ein Server, der nicht bereit wird, wird wieder entfernt, damit er nichts kostet.

#### Hetzner

- **Provider-Typ**: `hetzner`
- **Erfordert**: Umgebungsvariable `HETZNER_API_TOKEN`
- **Servertypen**: Verschiedene Größen (z. B. `cx11`, `cx21`, `cx31`)
- **Standorte**: Mehrere Rechenzentren (z. B. `fsn1`, `nbg1`, `hel1`)

#### DigitalOcean

- **Provider-Typ**: `digital-ocean`
- **Erfordert**: Umgebungsvariable `DIGITALOCEAN_API_TOKEN`
- **Servertypen**: Verschiedene Größen (z. B. `s-1vcpu-1gb`, `s-2vcpu-2gb`)
- **Standorte**: Mehrere Regionen (z. B. `fra1`, `nyc3`, `sgp1`)

#### Vultr

- **Provider-Typ**: `vultr`
- **Erfordert**: `VULTR_API_KEY`
- **Standorte**: z. B. `fra`, `ams`, `ewr`

#### Akamai (Linode)

- **Provider-Typ**: `linode`
- **Erfordert**: `LINODE_API_TOKEN`
- **Standorte**: z. B. `eu-central`, `us-east`

#### AWS

- **Provider-Typ**: `aws`
- **Erfordert**: `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY`
- **Standorte**: z. B. `eu-central-1`, `us-east-1`

#### Azure

- **Provider-Typ**: `azure`
- **Erfordert**: `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID`
- **Standorte**: z. B. `germanywestcentral`, `westeurope`

#### dataforest

- **Provider-Typ**: `dataforest`
- **Erfordert**: `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID`
- **Standorte**: `fra01`
- **Image**: Debian 13

#### Hinweise zu Vultr, Akamai (Linode), AWS, Azure und dataforest

- **AWS:** Zugriffsschlüssel eines IAM-Benutzers mit diesen Aktionen: `ec2:DescribeRegions`, `DescribeInstanceTypes`, `DescribeInstanceTypeOfferings`, `DescribeImages`, `DescribeSubnets`, `DescribeVpcs`, `DescribeInstances`, `DescribeNetworkInterfaces`, `DescribeAddresses`, `DescribeSecurityGroups`, `RunInstances`, `StartInstances`, `StopInstances`, `RebootInstances`, `TerminateInstances`, `ModifyInstanceAttribute`, `CreateSecurityGroup`, `AuthorizeSecurityGroupIngress`, `DeleteSecurityGroup`, `CreateNetworkInterface`, `DeleteNetworkInterface`, `AllocateAddress`, `AssociateAddress`, `ReleaseAddress` und `CreateTags` (alle `ec2:`), dazu `cloudwatch:GetMetricData` und `pricing:GetProducts`. Jeder Server belegt eine Elastic-IP-Adresse; AWS erlaubt standardmäßig 5 pro Region, erhöhen Sie daher zuerst das Kontingent **EC2-VPC Elastic IPs**. Angeboten werden nur Regionen, die im Konto aktiviert sind.
- **Azure:** App-Registrierung mit Clientgeheimnis und der Rolle **Mitwirkender** (Contributor) auf dem Abonnement. Registrieren Sie im Abonnement die Ressourcenanbieter `Microsoft.Compute`, `Microsoft.Network` und `Microsoft.Insights`. Jeder Server erhält eine eigene Ressourcengruppe.
- **Vultr:** API-Schlüssel. Geben Sie in der Zugriffskontrolle des Schlüssels die ausgehende IP-Adresse des Backends frei.
- **Akamai (Linode):** Persönliches Zugriffstoken mit Lese- und Schreibzugriff auf Linodes.
- **dataforest:** Persönliches Zugriffstoken des Teams, das Server anlegen darf, und die ID des Projekts, zu dem sie gehören. Das Team muss vollständig eingerichtet sein (Status `ready`).
- **Firewall:** Eingehender Traffic ist beim Provider vollständig offen, wie bei Hetzner. Für AWS und Azure wird dazu je Server eine Sicherheitsgruppe angelegt.
- **Preise:** Servertypen und Preise hängen vom Standort ab (`GET /api/clients/provisioning/providers/{type}/server-types?location=`, mit `currency`). Die Preise von AWS und Azure enthalten die Systemfestplatte (32 GB) und die öffentliche IPv4-Adresse, aber keinen Traffic. Die Preise von dataforest sind Nettopreise und enthalten die öffentliche IPv4-Adresse.

> Vultr, Akamai (Linode), AWS, Azure und dataforest wurden gegen einen Simulator ihrer dokumentierten APIs getestet, nicht gegen echte Konten.

## Wer Server bereitstellen darf (und wer zahlt)

Die Bereitstellung steht **bewusst jedem Benutzer mit dem Scope `clients:write` offen** (interaktiven Benutzern und PATs mit
diesem Scope); es gibt **kein Kontingent pro Benutzer**. Jeder bereitgestellte Server wird mit dem **Provider-Token des Betreibers**
erstellt (mit den oben genannten Zugangsdaten oder dem Token eines Bereitstellungs-Plugins). Jeder Server wird daher dem
Cloud-Konto des Betreibers in Rechnung gestellt, nicht dem anfragenden Benutzer.

- Die Bereitstellungsroute unterliegt einem Rate Limit von **5 Requests pro Minute** und Client-IP; darüber hinaus antwortet sie mit **429**.
- Zum Löschen des bereitgestellten Servers eines Workspaces (`DELETE /clients/{id}/provisioning`) sind dieselben Rechte nötig wie zum Löschen des Workspaces.
- Betreiber, die mehr Kontrolle benötigen, sollten einschränken, wer `clients:write` besitzt, die Provider-Tokens dort nicht setzen,
  wo keine Bereitstellung gewünscht ist (der Provider ist dann nicht verfügbar), Ausgabenlimits bzw. Budgetwarnungen beim Provider nutzen
  und die bereitgestellten Server regelmäßig prüfen (z. B. in der Admin-Übersicht oder in der Konsole des Providers).

## Ablauf der Bereitstellung

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant AC as Agent Controller
    participant P as Cloud-Provider
    participant S as Server
    participant D as Docker
    participant AM as Agent Manager

    U->>AC: Server bereitstellen
    AC->>P: Server erstellen
    P->>S: Server bereitstellen
    S->>S: Docker installieren (cloud-init)
    S->>S: gVisor-Runtimes installieren und prüfen (optional, Rollback bei Fehler)
    S->>S: KVM vorbereiten und gVisor-KVM-Runtimes registrieren (nur mit /dev/kvm, Rollback bei Fehler)
    S->>D: PostgreSQL-Container starten
    S->>D: Agent-Manager-Container starten
    S-->>P: Server bereit
    P-->>AC: Serverinformationen
    AC->>AC: Client-Entität anlegen
    AC->>AC: Bereitstellungsreferenz anlegen
    AC-->>U: Client angelegt
```

## Bereitstellungs-Request

Der Bereitstellungs-Endpoint akzeptiert ein `ProvisionServerDto` mit den folgenden Feldern:

### Pflichtfelder

- **`providerType`** Provider-Kennung (`"hetzner"`, `"digital-ocean"`, `"vultr"`, `"linode"`, `"aws"`, `"azure"`, `"dataforest"` oder ein Plugin)
- **`serverType`** Kennung des Servertyps (z. B. `"cx11"` für Hetzner, `"s-1vcpu-1gb"` für DigitalOcean)
- **`name`** Servername (Pflichtangabe)
- **`authenticationType`** Authentifizierungsart (`"api_key"` oder `"oidc"`)

### Optionale Felder

- **`description`** Serverbeschreibung
- **`location`** Slug des Rechenzentrumsstandorts (z. B. `"fsn1"`, `"nbg1"` für Hetzner; `"fra1"`, `"nyc3"` für DigitalOcean). Oberflächen laden lesbare Bezeichnungen über `GET /api/clients/provisioning/providers/:providerType/locations`.
- **`apiKey`** API-Schlüssel für die API_KEY-Authentifizierung (wird automatisch erzeugt, wenn nicht angegeben)
- **`oidcClientId`** OIDC-Client-ID (für die OIDC-Authentifizierung erforderlich)
- **`oidcClientSecret`** OIDC-Client-Secret (für die OIDC-Authentifizierung erforderlich)
- **`oidcIssuer`** OIDC-Issuer (optional, Standard ist `OIDC_ISSUER` des Controllers)
- **`oidcScope`** Scopes für den Client-Credentials-Grant (optional)
- **`gitRepositoryUrl`** URL des Git-Repositorys für den Agent-Workspace
- **`gitUsername`** Git-Benutzername für den Repository-Zugriff
- **`gitToken`** Git-Token bzw. persönliches Zugriffstoken für den Repository-Zugriff
- **`gitPassword`** Git-Passwort für den Repository-Zugriff (alternativ zum Token)
- **`agentDefaultImage`** Standard-Docker-Image für Agenten (Standard: `ghcr.io/forepath/agenstra-manager-worker:latest`)

## Schritte der Bereitstellung

1. **Servererstellung**: Der Provider erstellt eine Cloud-Serverinstanz
2. **Docker-Installation**: Der Server installiert Docker CE automatisch über ein cloud-init-User-Data-Skript
3. **gVisor-Runtime (optional)**: Unterstützt die CPU Hardwarevirtualisierung, lädt das Skript zunächst die KVM-Module (und macht sie dauerhaft), und zwar unabhängig von gVisor, sodass `/dev/kvm` für die Stufe microvm auch dann verfügbar ist, wenn sich gVisor nicht installieren lässt. Anschließend installiert es ein fest vorgegebenes, per Prüfsumme verifiziertes gVisor-Release, registriert die Docker-Runtimes `runsc-systrap` / `runsc-systrap-hostnet` (`--platform=systrap`, kein KVM erforderlich) neben der Standard-Runtime `runc` und prüft sie. Bei einem Fehler wird die Installation zurückgerollt; die Bereitstellung läuft weiter, und der Host bietet nur die Stufe standard an. Nur wenn `/dev/kvm` nutzbar ist, registriert und prüft das Skript danach `runsc-kvm` / `runsc-kvm-hostnet` (`--platform=kvm`) für die Stufe sandboxed-kvm; ein KVM-Fehler rollt nur die KVM-Runtimes zurück. Hosts mit nutzbarem `/dev/kvm` können außerdem die Stufe microvm anbieten, die auf dem Host nichts weiter benötigt (der Manager lädt das microVM-Worker-Image). Server in der Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure und dataforest-Droplets stellen `/dev/kvm` normalerweise nicht bereit, daher melden sandboxed-kvm und microvm dort in der Regel `unsupported`. Siehe [Host-Vorbereitung](./container-isolation.md#host-vorbereitung)
4. **Datenbank-Einrichtung**: Der PostgreSQL-Container wird mit Health Checks gestartet
5. **Bereitstellung des Agent-Managers**: Der Agent-Manager-Container wird bereitgestellt mit:
   - Authentifizierungskonfiguration (API-Schlüssel oder OIDC)
   - Datenbankverbindung zu PostgreSQL
   - Git-Repository-Konfiguration (falls angegeben)
   - Überschreibung des Standard-Agent-Images (falls angegeben)
6. **Client-Erstellung**: In der Datenbank wird eine Client-Entität mit dem Endpoint des Servers angelegt
7. **Speichern der Referenz**: Eine Bereitstellungsreferenz verknüpft den Client mit dem Cloud-Server

## Serverkonfiguration

Der bereitgestellte Server stellt Folgendes bereit:

- **HTTP / Socket.IO / VNC**: Port 3000 (`/api/`, `/socket/agents`, `/socket/vnc`, `/socket.io/`)

## Einsetzen der Umgebungsvariablen

Alle Konfigurationswerte werden auf dem bereitgestellten Server korrekt in die Datei docker-compose.yml eingesetzt:

- **Authentifizierung**: `STATIC_API_KEY` oder `AUTHENTICATION_METHOD=oidc` mit `OIDC_ISSUER`, `OIDC_TOKEN_VALIDATION=OFFLINE` und `OIDC_AUTHORIZED_PARTIES=<clientId>`. Das Client-Secret bleibt im Controller und gelangt nie auf den Server
- **Git-Konfiguration**: `GIT_REPOSITORY_URL`, `GIT_USERNAME`, `GIT_TOKEN`, `GIT_PASSWORD`
- **Agent-Image**: `AGENT_DEFAULT_IMAGE` (optionale Überschreibung des Worker-Images)
- **Container-Isolation**: Der Manager verwendet seine Standardwerte (`AGENT_SANDBOX_RUNTIME=runsc-systrap`, `AGENT_SANDBOX_KVM_RUNTIME=runsc-kvm`, Prüfungen aktiviert); das gVisor-Release und seine SHA-512-Prüfsummen sind im erzeugten cloud-init-Skript fest vorgegeben (derselbe Schritt läuft für jeden Provider und für über Decabill bereitgestellte Agent-Manager-Hosts)

Die Werte werden sicher vom Frontend über das Backend an das User-Data-Skript übergeben, das die docker-compose.yml mit allen korrekt gesetzten Umgebungsvariablen erzeugt.

## Bereitgestellte Server verwalten

### Serverinformationen anzeigen

- Serverinformationen (IP-Adresse, Status usw.) für einen bereitgestellten Client abrufen
- Serverkonfiguration und Bereitstellungsstatus anzeigen

### Bereitgestellten Server löschen

1. Öffnen Sie in der Workspace-Liste das Zeilenmenü des bereitgestellten Workspace
2. Klicken Sie auf „Löschen“
3. Bestätigen Sie das Löschen im Dialog **Workspace löschen** (er weist darauf hin, dass auch der Server gelöscht wird)

Das System:

- löscht die Cloud-Serverinstanz
- löscht die Client-Entität
- löscht die Bereitstellungsreferenz

Antwortet der Cloud-Provider nicht oder ist er nicht mehr verfügbar, wird der Workspace trotzdem gelöscht. Administratoren erhalten dann einen Hinweis mit der ID des Servers (Ereignis `client.deprovision_failed`), denn er läuft möglicherweise weiter und verursacht Kosten.

**Warnung**: Dadurch werden der Server und alle zugehörigen Daten dauerhaft gelöscht.

## API-Endpoints

### Server-Bereitstellung

- `GET /api/clients/provisioning/providers` - Verfügbare Bereitstellungs-Provider auflisten
- `GET /api/clients/provisioning/providers/:providerType/server-types` - Verfügbare Servertypen eines Providers abrufen
- `GET /api/clients/provisioning/providers/:providerType/locations` - Standortoptionen mit lesbaren Bezeichnungen abrufen
- `POST /api/clients/provisioning/provision` - Neuen Server bereitstellen und einen Client anlegen
- `GET /api/clients/:id/provisioning/info` - Serverinformationen für einen bereitgestellten Client abrufen
- `DELETE /api/clients/:id/provisioning` - Bereitgestellten Server und den zugehörigen Client löschen

Eine ausführliche API-Dokumentation finden Sie in den unten verlinkten Anwendungs- und API-Referenzdokumenten.

## Weiterführende Dokumentation

- **[Client-Verwaltung](./client-management.md)** Clients verwalten
- **[Container-Isolationsstufen](./container-isolation.md)** gVisor-Host-Vorbereitung und Sandbox-Umgebungen
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md)** Eigene Bereitstellungs-Provider hinzufügen
- **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)** Details zur Anwendung

---

_Details zur Bereitstellung finden Sie in den unten verlinkten Anwendungsdokumenten._
