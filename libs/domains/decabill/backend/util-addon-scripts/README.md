# decabill-backend-util-addon-scripts

What add-ons need again and again for work on servers of customers: values for shell scripts, `.env` files as Docker Compose reads them, and jobs that are not held up by a server that does not answer.

## Special rules

- `shellQuote` is the only way a value gets into a script. Scripts already on servers rely on its exact result.
- `parseEnvFile` reads every character once. Files come from customers and may be built to take long.
- Work of `JobRuns` goes on after its job has ended and is not started a second time beside itself.
