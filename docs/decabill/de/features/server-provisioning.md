<!-- nav: Server-Bereitstellung -->

# Server-Bereitstellung

Automatisierte Bereitstellung von Cloud-Servern über cloud-init, wenn Tarife Infrastruktur-Provider enthalten.

## Übersicht

Enthält eine [Abonnement](./subscriptions.md)-Bestellung einen [Servicetyp](./service-types-and-plans.md) mit aktivierter Bereitstellung, geht der Billing Manager so vor:

1. Er prüft die Verfügbarkeit beim Provider
2. Er reserviert einen Hostnamen in der Hostnamen-Zone des Mandanten (siehe [DNS Manager](./dns-manager.md#hostnamen-von-services))
3. Er legt einen Cloud-Server bei Hetzner Cloud oder DigitalOcean aus dem bei der Bestellung ermittelten Betriebssystem-Image an
4. Er führt cloud-init aus, um Docker zu installieren und den mitgelieferten Produkt-Stack bereitzustellen
5. Er legt den DNS-A-Record über den DNS-Provider der Zone an, sofern eine Hostnamen-Zone (oder die bisherige Konfiguration) besteht
6. Er speichert die Server-ID des Providers an der Abonnementposition

## Unterstützte Provider

Die eigenen Provider Hetzner und DigitalOcean sind **Contributor-Nest-Module** unter `contributors/hetzner` und `contributors/digital-ocean`. Jedes registriert in `onModuleInit` Provider-Metadaten und Laufzeit-Hooks (`provision`, Lebenszyklus, Katalog). Beide teilen sich `compatibilityGroup: host-cloud-init`, sodass ein Servicetyp sie als austauschbare Optionen anbieten kann (siehe [Provider-Auswahl durch Kunden](./customer-provider-selection.md)). Der Host-Code verteilt die Aufrufe über `ProvisioningDispatchService` und `ProviderCatalogDispatchService` (unbekannte Provider-IDs oder fehlende Hooks führen zu einem **sicheren Abbruch**).

#### Hetzner Cloud

- **Provider-ID:** `hetzner`
- **Erfordert:** `HETZNER_API_TOKEN`
- **Konfigurationsschlüssel:** `location` oder `region`, `serverType` (erforderlich), optional `firewallId`
- **Servertypen:** Werden live aus `GET /service-types/providers/hetzner/server-types` geladen
- **Betriebssystem-Images:** System-Images aus `GET /service-types/providers/hetzner/os-images` (Image-Referenz = kanonische ID, z. B. `ubuntu-26.04`)

#### DigitalOcean

- **Provider-ID:** `digital-ocean`
- **Erfordert:** `DIGITALOCEAN_API_TOKEN`
- **Konfigurationsschlüssel:** `region` (erforderlich), `serverType` (erforderlich)
- **Servertypen:** Werden live aus `GET /service-types/providers/digital-ocean/server-types` geladen
- **Betriebssystem-Images:** Distributions-Images aus `GET /service-types/providers/digital-ocean/os-images` (Image-Referenz = Slug, z. B. `ubuntu-26-04-x64`)

Weitere Cloud-Backends lassen sich über [Dynamische Provider-Plugins](./dynamic-provider-plugins.md) hinzufügen (`DYNAMIC_BILLING_PROVIDER_METADATA` für reine Admin-Metadaten oder `DYNAMIC_BILLING_PROVIDER_MODULES` mit vollständigen `provision`-Hooks und optionalem `nestModule`).

### Betriebssystem-Image

Das Server-Image ist nicht mehr fest vorgegeben. Jede Bestellung ermittelt eine providerneutrale Image-ID (zum Beispiel `ubuntu-26.04`) aus dem Standard des Tarifs, der Wahl des Kunden (sofern der Tarif sie erlaubt) und den Kompatibilitätslisten der Bereitstellungsoption und der Add-ons; die Abonnementposition speichert sie zusammen mit der Image-Referenz des Providers (Hetzner `ubuntu-26.04`, DigitalOcean `ubuntu-26-04-x64`). `provision` erhält beide als `osImage` und `osImageProviderRef`.

- Standard-Image ohne Konfiguration: **`ubuntu-26.04`**. Server, die vor der Betriebssystemwahl bereitgestellt wurden, sind als `ubuntu-22.04` erfasst; ältere, noch nicht bereitgestellte Positionen erhalten den Standard.
- Die eingebaute Bereitstellung (Server ohne Bereitstellung und die integrierten Stacks Agenstra Controller, Agenstra Manager und Decabill Billing) funktioniert auf Ubuntu ab 22.04, Debian ab 12 und der Enterprise-Linux-Familie Rocky Linux, AlmaLinux und CentOS Stream ab 9 (`ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9`): Pakete kommen über apt oder dnf, Docker über Dockers Installationsskript (apt) oder das Docker-CE-Repository (dnf), SSH nutzt den sftp-Server und Dienstnamen des Images, SELinux-Kennzeichnungen werden wiederhergestellt, ein aktives firewalld bekommt die Web-Ports geöffnet und Certbot erneuert über einen systemd-Timer. Tarife mit diesen Optionen lassen nur diese Images zu. Fedora und openSUSE unterstützt die eingebaute Bereitstellung nicht.
- Die Serverinformationen enthalten das Image (`metadata.osImage`, `metadata.osImageName`).

Siehe [Betriebssystemwahl durch Kunden](./customer-os-image-selection.md).

## Ablauf der Bereitstellung

```mermaid
sequenceDiagram
    participant API as Billing Manager
    participant P as Cloud-Provider
    participant S as Server
    participant DNS as DNS-Provider

    API->>P: Server anlegen (cloud-init-User-Data)
    P->>S: VM bereitstellen
    S->>S: "cloud-init: Docker + Stack"
    P-->>API: serverId + IP
    API->>DNS: createRecord(A hostname.zone, publicIp)
    API->>API: Abonnementposition auf aktiv setzen
```

## Mitgelieferter Produkt-Stack

Cloud-init installiert Docker CE und stellt auf der Instanz einen docker-compose-Stack bereit. Integrierte Servicearten:

| Service-ID            | Stack                                                                                                                                                                                                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agenstra-controller` | PostgreSQL (pgvector), Valkey, OpenSearch, Agenstra Controller API (api/worker/scheduler), Agent Console, Nginx + Certbot unter `/opt/agent-controller`. Stellt `MCP_OAUTH_PUBLIC_BASE_URL` (`http://{fqdn}:3100`) und ein zufälliges `MCP_OAUTH_CALLBACK_SECRET` für die OAuth-Callbacks der Environment-MCPs bereit. |
| `agenstra-manager`    | PostgreSQL, Agenstra Manager API, Nginx unter `/opt/agent-manager`                                                                                                                                                                                                                                                     |
| `decabill-billing`    | PostgreSQL, Valkey, OpenSearch, Decabill Billing API (api/worker/scheduler), Billing Console, Nginx + Certbot unter `/opt/decabill-billing`                                                                                                                                                                            |

Die Container teilen sich ein festgelegtes Anwendungsverzeichnis auf dem Host (meist unter `/opt/`). Umgebungsvariablen für Authentifizierung, Datenbankverbindung und produktspezifische Einstellungen werden aus der angeforderten Konfiguration des Abonnements in die generierte Compose-Datei eingesetzt.

### Server ohne Bereitstellung

Tarife können auch die Option **keine Bereitstellung** anbieten (`service: none`). Der Server wird dann ohne Produkt-Stack und ohne Skript angelegt. Seine User-Data setzen nur die SSH-Grundabsicherung: den generierten Plattformschlüssel in den `authorized_keys` von root, deaktivierte Passwort-Authentifizierung und eine auf Schlüssel beschränkte Root-Anmeldung. Diese Einstellungen stehen im Drop-in `00-decabill-hardening.conf` und überschreiben damit Drop-ins des Images wie `50-cloud-init.conf`. Kunden zeigen den Zugangsschlüssel wie gewohnt auf der Serviceseite an. Script-Skripte von Add-ons werden weiterhin angehängt. Der Update-Job überspringt diese Elemente. Siehe [Skripte](./scripts.md#verknüpfung-mit-tarifen).

OpenSearch läuft bei `agenstra-controller` und `decabill-billing` mit einem Knoten, ist nur an das Compose-Netzwerk gebunden (ohne Host-Port) und erhält während cloud-init die Einstellung `vm.max_map_count=262144`. Bereits bereitgestellte Hosts übernehmen dies nicht allein durch ein Image-Pull; stellen Sie den Host neu bereit oder ersetzen Sie seine Compose-Datei.

Auf `agenstra-manager`-Hosts installiert cloud-init direkt nach Docker eine fest versionierte, per Prüfsumme verifizierte gVisor-Version. Sie registriert die Docker-Runtimes `runsc-systrap` und `runsc-systrap-hostnet`, die die Container-Isolationsstufe **sandboxed** für Agenstra-Umgebungen ermöglichen. Die Standard-Runtime von Docker bleibt `runc`.

Bietet der Host Hardware-Virtualisierung (`/dev/kvm` oder eine CPU mit `vmx` / `svm`, deren KVM-Module sich laden lassen), registriert cloud-init zusätzlich `runsc-kvm` und `runsc-kvm-hostnet` für die Stufe **sandboxed-kvm** (gVisor auf seiner KVM-Plattform). Auf dem Host werden weder libvirt noch QEMU installiert. Dasselbe `/dev/kvm` ermöglicht auch die Stufe **microvm** (eine KVM-microVM pro Umgebung). Cloud-init bereitet sie zuerst und unabhängig von gVisor vor, sodass sie auch dann verfügbar ist, wenn die gVisor-Installation fehlschlägt. Die Stufe benötigt sonst nichts auf dem Host, da libvirt und QEMU im microVM-Worker-Image enthalten sind, das der Agent Manager herunterlädt. Server bei Hetzner Cloud und DigitalOcean stellen KVM normalerweise nicht bereit, daher bieten diese Hosts nur `sandboxed` an.

Beide Schritte sind optional und lassen die Bereitstellung nie fehlschlagen. Bei einem Fehler werden sie zurückgerollt; ein KVM-Fehler rollt nur die KVM-Runtimes zurück, und der Host behält alles, was er einrichten konnte (mindestens Standard-Docker).

**SSH-Zugang:** Jedes bereitgestellte Element erhält ein neu generiertes ed25519-Schlüsselpaar. Der private Schlüssel wird verschlüsselt am Element gespeichert, und der Kunde kann ihn einmalig anzeigen. Der öffentliche Schlüssel gelangt auf zwei Wegen auf den Server:

- **Beim Anlegen über die Provider-API (Hetzner, DigitalOcean):** Der Schlüssel wird als temporäre SSH-Key-Ressource registriert und beim Anlegen des Servers übergeben. Direkt danach wird er gelöscht, auch wenn das Anlegen fehlschlägt. Der Server behält den Schlüssel, und im Konto sammeln sich keine Schlüssel an. Mit einem SSH-Schlüssel vergibt der Provider kein Root-Passwort. Lässt sich der Schlüssel nicht registrieren, wird die Bereitstellung nur mit User-Data fortgesetzt und eine Warnung protokolliert.
- **In den User-Data:** Jedes generierte Skript schreibt den Schlüssel in die `authorized_keys` von root und installiert das sshd-Drop-in `00-decabill-hardening.conf` (`PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `PermitRootLogin prohibit-password`). Vor dem Neustart von sshd prüft es die Konfiguration mit `sshd -t`. Das Drop-in wird vor Drop-ins des Images wie `50-cloud-init.conf` einsortiert, daher gelten seine Werte. Eigene Vorlagen im Modus `user-data-template` sind das eigene Skript des Admins; für sie gilt nur der providerseitige Schlüssel.

**Abruf der User-Data:** Generierte Skripte können die User-Data-Grenzen der Anbieter überschreiten. Anbieter mit `supportsRemoteUserData` (Hetzner Cloud und DigitalOcean, deren Server standardmäßig eine öffentliche Netzwerkschnittstelle haben) erhalten deshalb statt des vollständigen Skripts ein kleines Startskript fester Größe, sobald `BILLING_PUBLIC_API_URL` gesetzt ist:

1. Bei der Bereitstellung speichert Decabill das vollständige Skript (User-Data des Stacks inklusive angehängter Add-on-Skripte) verschlüsselt als Payload. Zusätzlich erzeugt es ein einmaliges Bootstrap-Token, von dem nur der SHA-256-Hash gespeichert wird.
2. Beim ersten Start ruft das Startskript die Payload ausschließlich per HTTPS über `GET {BILLING_PUBLIC_API_URL}/public/scripts/payloads/{id}` ab (Startskripte von vor der Umbenennung in „Skripte“ nutzen `/public/cloud-init/payloads/{id}`, das als veralteter Alias weiter bedient wird). Das Token sendet es im Header `X-Decabill-Bootstrap-Token`, den Mandanten in `X-Tenant`. Solange das Netzwerk noch nicht bereit ist, wiederholt es den Abruf etwa zehn Minuten lang.
3. Das Startskript prüft die SHA-256-Prüfsumme der Payload, die im Startskript eingebettet ist, und bestätigt den Empfang (`POST …/ack`). Die Bestätigung löscht Payload und Token auf dem Server. Anschließend führt das Startskript die Payload aus tmpfs (`/run/decabill-bootstrap`) aus und löscht sie danach. Der Exit-Code der Payload wird zum Exit-Code des Startskripts.
4. Ohne Bestätigung kann die Payload höchstens 5-mal abgerufen werden. Sie läuft nach `BILLING_SCRIPT_PAYLOAD_TTL_MINUTES` ab (Standard 60), und der Job `script-payload-cleanup.coordinator` löscht sie. Payloads werden außerdem gelöscht, wenn die Bereitstellung scheitert, bevor ein Server existiert, und wenn der Service entfernt wird.

Jede Ablehnung (unbekannte ID, falsches Token, abgelaufen, Grenze erreicht, bereits bestätigt) antwortet mit `404`, und die Routen sind auf 60 Anfragen pro Minute und Client begrenzt. Hinter einem Reverse Proxy setzen Sie `TRUST_PROXY`, damit die Grenze je Server gilt und nicht für die Adresse des Proxys. Administratoren sehen Bereitstellungsart und Status (Abruf ausstehend, abgerufen, bestätigt, abgelaufen) in den Servicedetails. Bei Abruf enthalten die beim Anbieter gespeicherten User-Data und die Instanz-Metadaten nur das Startskript, nicht die generierten Geheimnisse.

Das vollständige Skript bleibt wie bisher in den User-Data des Anbieters, wenn einer dieser Fälle zutrifft:

- Der Anbieter ist nicht entsprechend gekennzeichnet.
- `BILLING_PUBLIC_API_URL` ist leer oder nicht `https:`.
- `BILLING_SCRIPT_REMOTE_DELIVERY` ist `false`.
- Die User-Data sind kein ausführbares Skript, etwa ein `#cloud-config`-User-Data-Template.

**Grenzen für User-Data (direkte Übermittlung):** Decabill übermittelt User-Data an Hetzner Cloud als Klartext, da Hetzner den übermittelten `user_data`-String auf 32768 Zeichen begrenzt und base64 ein Drittel hinzufügen würde. Hetzner-User-Data über dieser Grenze werden vor dem Anlegen des Servers abgelehnt. User-Data bei DigitalOcean sind auf 64 KiB begrenzt. Bei Abruf gelten diese Grenzen nur für das Startskript (etwa 1,5 KiB).

Früher bereitgestellte Hosts erhalten neue Isolations-Runtimes mit dem nächsten geplanten Update (siehe [Update-Scheduler für Abonnementpositionen](#update-scheduler-für-abonnementpositionen)). Siehe [Agenstra-Container-Isolationsstufen](../../../agenstra/en/features/container-isolation.md).

Betreiber wählen Serviceart und Image-Tags über die Konfiguration von Servicetyp und Tarif; der Update-Scheduler lädt regelmäßig die neuesten getaggten Images.

**Auslieferung über den Node-Agent:** Ist `BILLING_NODE_AGENT_DELIVERY` aktiv, erhalten Anbieter mit `supportsNodeAgent` (Hetzner Cloud und DigitalOcean) nur den Agent-Installer (selbst inline oder über das Startskript). Das erzeugte Skript wird zum ersten eingeplanten Vorgang des Agents, der Exit-Code und Ausgabe zurückmeldet (`node_action.failed` bei Fehlern). Siehe [Node-Agent](./node-agent.md).

## Benutzerdefinierte Serviceart

Tarife können `providerConfigDefaults.service` auf `custom` setzen und auf die ID einer Skript verweisen. Dieser Weg stellt einen einzelnen Docker-Service bereit, der durch eine Admin-Vorlage definiert ist, statt der mitgelieferten Stacks agenstra-controller, agenstra-manager oder decabill-billing.

Benutzerdefiniertes cloud-init installiert Docker und startet einen Compose-Service mit aufgelösten Umgebungsvariablen. Es installiert weder Nginx noch Certbot noch die mitgelieferten PostgreSQL- und Produkt-Container. Der Update-Scheduler für Abonnementpositionen überspringt benutzerdefinierte Positionen.

Metadaten der Umgebungsvariablen, die Admin-Oberfläche und das Verhalten des Bestellformulars beschreibt **[Skripte](./scripts.md)**.

## TLS und DNS

TLS verwendet Let's Encrypt über Certbot, das cloud-init installiert (pip/venv unter `/opt/certbot`):

- Ein erstes Bootstrap-Zertifikat wird mit OpenSSL erzeugt, damit Nginx sofort starten kann
- Produktivzertifikate werden mit `certbot certonly --webroot` für den FQDN der Instanz (`<hostname>.<Hostnamen-Zone>`) angefordert
- Bei Erfolg wechselt Nginx auf die Zertifikatspfade von Let's Encrypt
- Automatische Erneuerung per Crontab mit einem Deploy-Hook, der den Nginx-Container neu lädt

Der A-Record entsteht in der **Hostnamen-Zone** des Mandanten (Administration → Anbieter → DNS) über den DNS-Provider dieser Zone. Die Position speichert Zone und Record-ID, sodass der Rückbau den Record aus der Zone löscht, in der er angelegt wurde. Ohne Hostnamen-Zone gelten weiterhin die bisherigen Einstellungen `CLOUDFLARE_ZONE_ID` und `DNS_BASE_DOMAIN`; beim Start werden sie für Mandanten ohne Zonen einmalig als Plattformzone mit Hostnamen-Markierung übernommen. Fehlt beides, wird kein Record angelegt (nur eine Warnung), und der Server wird trotzdem bereitgestellt. Siehe [DNS Manager](./dns-manager.md).

Umgebung:

| Variable                       | Zweck                                                                                                          |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `LETS_ENCRYPT_EMAIL`           | E-Mail-Adresse des ACME-Kontos                                                                                 |
| `BILLING_DEFAULT_DNS_PROVIDER` | DNS-Provider für neue Zonen (Standard `cloudflare`)                                                            |
| `CLOUDFLARE_API_TOKEN`         | Cloudflare-API-Token (Mandanten-Einstellung, kein Neustart)                                                    |
| `CLOUDFLARE_ZONE_ID`           | Bisherige Konfiguration: Zone für die A-Records, wenn keine Hostnamen-Zone besteht                             |
| `DNS_BASE_DOMAIN`              | Bisherige Konfiguration: Basisdomain für Hostnamen und Zertifikate ohne Hostnamen-Zone (Standard `spirde.com`) |

Cloud-init wartet, bis der DNS-A-Record (`proxied: false`) auf den Host auflöst, bevor es das Zertifikat anfordert.

## SSH-Zugang

Die Bereitstellungsvorlagen konfigurieren SSH für den Betriebszugang. Schlüsselbasierte Authentifizierung ist aktiviert; Passwort-Authentifizierung ist in der generierten `sshd`-Konfiguration deaktiviert.

Der private Bereitstellungsschlüssel wird verschlüsselt an der Abonnementposition gespeichert und von der Plattformautomatisierung genutzt (Updates, Add-ons, Hilfsfunktionen zur Größenänderung). Kunden, die direkten Zugriff auf die Maschine benötigen, können diesen Schlüssel **einmalig** anzeigen über:

`GET /subscriptions/{subscriptionId}/items/{itemId}/ssh-access-key`

Eine erfolgreiche Anzeige setzt `sshAccessGranted` am Element (aus `ssh_access_granted_at`), liefert den privaten OpenSSH-Schlüssel einmalig und sperrt weitere Anzeigen (`409`). Das Ansehen des Schlüssels kann den technischen Support für diesen Service einschränken. Das Übersichts-Dashboard zeigt vor der Anzeige einen Hinweis zur Bestätigung und nach der Freigabe des Zugangs ein Badge.

Bei erfolgreicher Anzeige werden ein Webhook (`subscription.ssh_access_granted`) und eine E-Mail an den Kunden gesendet, beide nur mit Metadaten (nie mit dem Schlüssel). Die E-Mail bittet den Empfänger, sich an den Support zu wenden, falls er die Aktion nicht selbst ausgeführt hat.

### Pinning des SSH-Host-Schlüssels

SSH-Verbindungen der Plattform (Anmeldeprobe bei der Bereitstellung, Updates von Positionen, Add-on-Skripte, Container Manager) prüfen den Host-Schlüssel des Servers. Die Provider-APIs geben keine Host-Schlüssel heraus, daher verwendet Decabill **Trust on First Use**: Die erste erfolgreiche Verbindung nach der Bereitstellung pinnt den SHA-256-Fingerabdruck (`SHA256:...`, verschlüsselt gespeichert in `ssh_host_key_fingerprint` der Abonnementposition), und jede spätere Verbindung muss denselben Schlüssel vorweisen. Bei einem abweichenden Schlüssel wird die Verbindung mit einer klaren Fehlermeldung und einem Fehlerprotokolleintrag abgelehnt (möglicher Man-in-the-Middle-Angriff oder wiederverwendete IP-Adresse). Wird für das Element ein neuer Server bereitgestellt, wird der Pin gelöscht. Nach einem legitimen Schlüsselwechsel (neu aufgebauter oder wiederhergestellter Server) setzt ein Admin oder Manager den Pin mit `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/reset-ssh-host-key` zurück (Scope `subscriptions:admin`, wird auditiert); die nächste Verbindung pinnt den neuen Schlüssel. Der Fallback zum Ausschalten über das Gastsystem bei DigitalOcean (ohne Kontext einer Abonnementposition) prüft keine Host-Schlüssel.

**Akzeptiertes Risiko [DR-001](../security/accepted-risks.md#dr-001-bereitstellungs-ssh-cloud-init-templates):** Cloud-init kann für die Automatisierung beim ersten Start Root-SSH-Zugang konfigurieren und `authorized_keys` für root installieren. Zu den ausgleichenden Maßnahmen gehören Netzwerkbeschränkungen, Schlüsselrotation und Zugang über einen Bastion-Host. Siehe [Sicherheit (Akzeptierte Risiken)](../security/accepted-risks.md).

## Verschachtelte Bereitstellungs-Token

Optionale `requestedConfig`-Schlüssel bei der Abonnementbestellung ermöglichen es der bereitgestellten Instanz, selbst weitere Server bereitzustellen:

- `hetznerApiToken` - Hetzner-API-Token, das in die Umgebung der Instanz eingefügt wird
- `digitaloceanApiToken` - DigitalOcean-API-Token, das in die Umgebung der Instanz eingefügt wird

Verwenden Sie diese nur, wenn der Produkt-Stack eine verschachtelte Cloud-Automatisierung benötigt.

## Serverinformationen und -steuerung

Nach der Bereitstellung:

- `GET /subscriptions/{subscriptionId}/items/{itemId}/server-info` - Live-Status aus der Provider-API
- Starten, Stoppen und Neustarten über Aktions-Endpoints (siehe [Dashboard und Serversteuerung](./dashboard-and-server-control.md))

## Update-Scheduler für Abonnementpositionen

Ein Scheduler im Hintergrund verbindet sich im Abstand von `SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL` (Standard 24 Stunden) per SSH (Schlüssel an der Abonnementposition gespeichert) mit jedem bereitgestellten Host und führt aus:

```bash
docker compose up -d --pull=always
```

im Anwendungsverzeichnis. Dadurch werden die neuesten Container-Images geladen und die Services neu erstellt. Fehler werden auf dem Host unter `/var/log/agent-controller-update.log`, `/var/log/decabill-billing-update.log` oder dem entsprechenden Pfad der jeweiligen Serviceart protokolliert.

Auf `agenstra-manager`-Hosts aktualisiert das Update zuerst die Container-Isolations-Runtimes. Es schreibt das aktuelle Skript zur Host-Vorbereitung nach `/opt/agent-manager/agenstra-gvisor.sh` und führt `install` aus. Hosts, die bereitgestellt wurden, bevor es eine Isolationsstufe gab (z. B. `sandboxed-kvm`), erhalten sie auf diesem Weg, sofern der Host sie unterstützt.

Die Aktualisierung ist idempotent. Sie lädt nur Docker neu, laufende Umgebungen werden also nicht neu gestartet. Sie lässt das Update nie fehlschlagen: Ein Fehler wird als Warnung protokolliert, der Host behält seine bisherigen Runtimes, und der Agent Manager prüft, was er tatsächlich ausführen kann. Neue Runtimes erscheinen sofort in den Fähigkeiten des Managers, wenn das Update den Manager neu erstellt hat. Andernfalls erscheinen sie bei seiner nächsten geplanten Prüfung oder über **Isolation erneut prüfen** in der Konsole.

Der Update-Befehl schlägt fehl (Exit-Code ungleich null, `ERROR: Update failed` im Log), wenn `docker compose` fehlschlägt oder das Anwendungsverzeichnis fehlt.

## Benachrichtigungen zum Ergebnis der Bereitstellung

Wenn eine Abonnementposition die Cloud-Bereitstellung abschließt (oder sie fehlschlägt), veröffentlicht Decabill:

| Event                           | Wann                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `subscription.provisioned`      | Das Element erreicht nach dem Anlegen des Servers `provisioningStatus=active` (enthält itemId, hostname, service, providerReference) |
| `subscription.provision_failed` | Die Bereitstellung schlägt fehl (enthält itemId, errorMessage, optional providerReference; nie Konfigurationsgeheimnisse)            |

Siehe [Webhooks](./webhooks.md).

## Optionale Instanzkonfiguration

Die `requestedConfig` eines Abonnements kann den Authentifizierungsmodus des bereitgestellten Stacks (`users`, `api-key`, `oidc`, `saml`), SMTP-Einstellungen sowie Git- oder API-Zugangsdaten enthalten, soweit das Tarifschema dies zulässt. Die Werte werden sicher über die User-Data in die Umgebung der generierten Compose-Datei übergeben.

## API-Endpoints

| Methode | Pfad                                                 | Zweck                                |
| ------- | ---------------------------------------------------- | ------------------------------------ |
| GET     | `/service-types/providers`                           | Provider und Schemas auflisten       |
| GET     | `/service-types/providers/{providerId}/server-types` | Servertypen und Preise               |
| POST    | `/availability/check`                                | Kapazitätsprüfung vor der Bestellung |
| GET     | `/subscriptions/.../server-info`                     | Live-Metadaten des Servers           |

Die Bereitstellung selbst wird intern durch die Abonnement- und Nachbestellungs-Services ausgelöst, nicht über einen eigenständigen öffentlichen Endpoint.

## Weiterführende Dokumentation

- **[Abonnements](./subscriptions.md)** Bestellablauf
- **[Nachbestellungen](./backorders.md)** Erneuter Versuch, wenn keine Kapazität verfügbar ist
- **[DNS Manager](./dns-manager.md)** DNS-Zonen, Hostnamen-Zone und DNS-Provider
- **[Servicetypen und Tarife](./service-types-and-plans.md)** Provider-Schemas
- **[Betriebssystemwahl durch Kunden](./customer-os-image-selection.md)** Betriebssystem-Images je Bestellung
- **[Dashboard und Serversteuerung](./dashboard-and-server-control.md)** Energieaktionen
- **[Sicherheit (Akzeptierte Risiken)](../security/accepted-risks.md)** **DR-001** SSH bei der Bereitstellung
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Schemas für Serverinformationen

---

_Bereitgestellte Instanzen gehören dem abonnierenden Kunden im aktuellen Mandantenkontext._
