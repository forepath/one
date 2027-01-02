# @decabill/agenstra-controller

Agenstra with its console on a server of its own.

## Terms

| Term  | Meaning                                                                 |
| ----- | ----------------------------------------------------------------------- |
| Stack | The containers that run on the server, and the script that sets them up |

## Special rules

- Plans store the key. Plans from before the key existed mean this stack too.
- The script is checked with `bash -n` in the tests, because an error would only show on a customer's server.
