# @forepath/digital-ocean

Servers, prices and charts of DigitalOcean.

## Terms

| Term    | Meaning                                                                                 |
| ------- | --------------------------------------------------------------------------------------- |
| Droplet | A server.                                                                               |
| Size    | A server type, for example `s-1vcpu-1gb`.                                               |
| Slug    | Name of an image, size or region. Our id `ubuntu-26.04` is the slug `ubuntu-26-04-x64`. |

## Special rules

- Regions are `available` only while they take new droplets.
- A public key has to be in the account to be used. The client adds it for the creation and removes it again.
- The CPU usage comes as seconds per mode that only grow. The client turns them into percent.
- A resize keeps the disk size, so that a later downgrade stays possible.
