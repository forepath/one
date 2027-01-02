# @decabill/resellerinterface

Domains and DNS of ResellerInterface.

## Terms

| Term    | Meaning                                           |
| ------- | ------------------------------------------------- |
| Session | Result of the sign-in, which later requests reuse |
| Sandbox | The test system. It needs an account of its own   |

## Special rules

- A session is kept for 15 minutes per account and started again when ResellerInterface has ended it.
- A customer account uses only its own credentials, never those of the platform.
