# GEMINI.md

## Project Overview
This repository contains **firewalla-bridge**, a lightweight Node.js REST API gateway running in Docker that connects directly to a local Firewalla hardware box over the LAN (TCP port 8833) without requiring a paid Firewalla MSP cloud subscription.

It exposes standardized REST endpoints compatible with **Home Assistant**, **Tronbyt / Tidbyt** pixel displays, and custom homelab monitoring dashboards.

## Key Technologies & Architecture
- **Runtime:** Node.js (v20+, ES modules with `"type": "module"`)
- **HTTP Framework:** Express
- **Containerization:** Docker & Docker Compose (`ghcr.io/brombomb/firewalla-bridge:latest`)
- **Testing:** Node.js built-in test runner (`node --test test/**/*.test.js`), run via `npm test`
- **Specification:** OpenAPI 3.0 (`public/openapi.json`) with interactive Scalar documentation (`/docs`)
- **Dashboard:** Plain HTML/CSS/JS frontend served from `public/index.html`

## Documentation Requirement
> [!IMPORTANT]
> **Code changes must always have appropriate documentation updated.**
> Whenever adding, modifying, or removing features, routes, query parameters, payloads, configuration options, or behaviors, you must ensure the corresponding documentation and user-facing assets are updated in lockstep:
> 
> 1. **API Reference (`docs/api.md`):** Keep endpoint tables, HTTP methods, query parameters, request bodies, response models, status codes, and curl/JSON examples in sync with code changes.
> 2. **OpenAPI Specification (`public/openapi.json`):** Keep OpenAPI 3.0 schemas, path items, request/response models, and tags up to date. Verify syntax and validity with `node -e "JSON.parse(require('fs').readFileSync('public/openapi.json'))"`.
> 3. **Landing Page Dashboard (`public/index.html`):** Keep the Available REST Endpoints directory, stat cards, live metric polling, and version tags consistent with the backend routes.
> 4. **Home Assistant Guide (`docs/home-assistant.md`):** Update sensor definitions, `rest` resource configurations, Lovelace card examples, and `rest_command` automations whenever endpoints or capabilities change.
> 5. **Deployment Configs & Readme (`README.md`, `docker-compose.yml`, `.env.example`):** Keep environment variables, defaults, feature lists, and setup instructions current.

## Development & Security Conventions
- **Testing:** Always run `npm test` before completing tasks. All unit and regression tests must pass with zero failures. Add new unit tests in `test/` for any new endpoints, utility functions, or middleware.
- **Strict Read-Only by Default:** The bridge must remain strictly read-only unless `ENABLE_MUTATIONS=true` (or `ENABLE_ACTIONS=true`) is explicitly configured. All write or action endpoints must be gated with `mutationGuard` (`src/middleware/actions.js`).
- **Input Validation & Sanitization:**
  - Sanitize all parameters and path IDs using strict regular expressions (e.g. MAC address, alphanumeric ID).
  - Enforce bounds on numerical inputs (e.g. durations, limits, offsets).
  - Rate-limit or debounce resource-heavy operations (e.g. speed tests).
  - Use `asyncHandler` on all asynchronous route handlers to prevent unhandled promise rejections.
  - Never use `innerHTML` in `public/index.html` for dynamic data; always use `textContent` to prevent XSS.
