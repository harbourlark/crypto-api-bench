# Security Policy

## Scope

`crypto-api-bench` queries public order book endpoints only and never requires or reads exchange API keys.

## Authenticated extensions

If you fork or extend this project to benchmark private or authenticated endpoints:

- Always configure strict IP whitelists on your exchange API keys.
- Grant only the minimum read permissions required for the endpoints you test (never enable withdrawals or unnecessary trading permissions).
- Store credentials in environment variables or a secrets manager, never in source files or command-line history.

## Reporting a vulnerability

Please open a private security advisory on GitHub or report the issue via https://github.com/harbourlark/crypto-api-bench/issues without including sensitive credentials or logs.
