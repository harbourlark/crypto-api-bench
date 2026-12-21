# Contributing

Contributions that keep `crypto-api-bench` fast, clean, and strictly typed are welcome.

## Development setup

```bash
npm install
npm run typecheck
npm run build
npm run smoke
```

## Guidelines

- Keep all exchange calls routed through the typed Siebly SDKs (no hardcoded exchange REST URLs or raw `fetch` calls).
- Reuse exported SDK types and avoid `any` casts.
- Run `npm run typecheck && npm run build && npm run smoke` before opening a pull request.
