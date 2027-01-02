# @forepath/hetzner

Servers, prices and charts of Hetzner Cloud.

## Terms

| Term         | Meaning                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------- |
| Location     | Data centre park, for example `fsn1`. Plans store it as `location`, all other clouds use `region`. |
| System image | Image of Hetzner. Its name is our id of the image, for example `ubuntu-26.04`.                     |

## Special rules

- All servers of a project share the private networks, so services can reach each other over them.
- The list of server types is the same for all locations. What a location offers is checked when ordering.
- Firewalls are part of the request that creates a server, so a server is never open for a moment.
- A change of the type keeps the disk size, so that a later downgrade stays possible.
