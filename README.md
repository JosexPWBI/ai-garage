# AI Garage

React frontend and Express API for the Project We Built It garage advisor. The frontend and API are separate Render services. Supabase handles sign-in and saved builds. The API calls the OpenAI Responses API.

## API environment variables

Set these on the API service (`server.js`, Render service `ai-garage-api`). Do not commit values.

| Name | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Project URL, the same value as the frontend `VITE_SUPABASE_URL`, with no path. The API uses it to verify the signed-in user's access token. |
| `SUPABASE_ANON_KEY` | Yes | The anon key, the same value as `VITE_SUPABASE_ANON_KEY`. Used only to verify tokens with Supabase Auth. This is not a service-role key. |
| `CORS_ORIGIN` | No | Browser origins allowed to call the API, comma-separated, no trailing slash. When this is unset, the API allows `https://ai-garage.onrender.com`, which is the static site. Set it only to replace that default, and include the static site when you do, for example `https://ai-garage.onrender.com,http://localhost:5173`. |
| `OPENAI_API_KEY` | Yes | Existing key for the Responses API. |
| `PORT` | No | Render sets this. Local default is `3001`. |

`POST /api/garage-advice` accepts a signed-in `Authorization: Bearer <supabase access token>`. Each signed-in user can request advice 10 times per 10 minutes. A visitor with no session can request advice 5 times per API process, tracked by IP, and then has to sign in. The browser also counts those 5 visits. Both counters live in memory or local storage and reset when the process restarts or site data is cleared. On Render the API trusts one proxy hop so the guest IP is the visitor, not the load balancer.

Build notes from the form are sent with the advice request, capped at 2,000 characters, and treated as context about the car.

## eBay parts search

`GET /api/parts-search` looks up parts with the eBay Buy Browse API. The Find Parts section calls `https://ai-garage-api.onrender.com/api/parts-search`, the same API host the page already uses for garage advice. No new frontend variable is required.

| Name | Required | Purpose |
| --- | --- | --- |
| `EBAY_APP_ID` | Yes | eBay production client ID. Used only to mint a client-credentials token. |
| `EBAY_CERT_ID` | Yes | eBay production client secret. Used only to mint that token. |
| `EBAY_DEV_ID` | No | May be set for the eBay developer account. Parts search does not read it. |
| `EBAY_COMPATIBILITY_CATEGORY_ID` | No | Category used for Taxonomy trim and engine lists. Default is `33559`. Parts search still uses category `6028`. |
| `SEMA_API_KEY` | No | Reserved for the SEMA Data API v2 (ACES/PIES) fitment provider. Leave empty. The stub does nothing unless this is set, and even then it does not call SEMA. |
| `SEMA_API_BASE_URL` | No | Reserved base URL for a future SEMA Data API v2 client. Leave empty. The stub does not read it. |

These are set on the API service. Do not commit the values. If `EBAY_APP_ID` or `EBAY_CERT_ID` is missing, the route returns 503.

Query parameters are `year`, `make`, `model`, and `part`, plus optional `trim`, `bodyStyle`, and `engine`. Each value is length-limited. The API requests an application token (`scope` `https://api.ebay.com/oauth/api_scope`), keeps that token in memory, and refreshes it shortly before `expires_in`. Credentials are read from the environment only and are never logged or returned.

`GET /api/fitment-options` returns trim and engine strings for a resolved launch-platform car. It calls the Taxonomy API `get_compatibility_property_values` on marketplace `EBAY_US`. Parts search stays on category `6028`. Taxonomy uses category `33559` because `6028` is disabled for parts compatibility. Set `EBAY_COMPATIBILITY_CATEGORY_ID` to use another compatibility-enabled category, such as leaf `33564`. Values are cached for 24 hours. eBay's Trim value joins trim and body style, for example `EX Sedan 4-Door`. The form shows those exact strings, and a separate trim and body style are sent only when they map to one of them. Lookups are limited to 60 per IP per hour and 2,000 per process per day, separate from parts search. If the taxonomy lookup fails, the compatibility check still runs with Year, Make, and Model only. A badge still requires eBay to return `COMPATIBLE`.

Search uses marketplace `EBAY_US` and a keyword built from the vehicle and the part, scoped to eBay Motors parts and accessories (category `6028`) when that category is accepted. Launch platforms are Honda Accord, Honda Civic, Mazda MX-5 Miata, Toyota 86 / GR86 / Scion FR-S / Subaru BRZ, Subaru WRX, and Nissan Z (350Z, 370Z, and the 2023-on Z). The year, make, and model are normalized to those catalog names, and a known trim or body style is kept when the text gives one.

For a resolved launch-platform vehicle, search sends `compatibility_filter` as `Year`, `Make`, `Model`, `Trim` when a trim is known, and `Engine` when the engine matches an eBay taxonomy value. The same properties are sent to `POST /buy/browse/v1/item/{item_id}/check_compatibility`, using the property names eBay returned. The badge `Fits your car (eBay fitment)` is shown only when that call returns `COMPATIBLE`. `NOT_COMPATIBLE` listings are dropped. `UNDETERMINED`, a failed call, an unrecognized status, an engine or trim that is not in eBay's list, or a vehicle that matches a launch family but not one catalog identity (for example a 2009 Nissan Z) stay in the results with `Needs manual fitment verification` and no badge. Fitment is never inferred from a listing title or from an LLM. `compatibilityMatch` on the search response is used only to decide which listings to check first.

Vehicles outside the launch platforms still search. They get no fit badge, and the response notice is `Verified fitment coming later.`

eBay call budget stays inside the existing search limits: 20 searches per IP per hour and 1,500 searches per process per day. Compatibility checks are cached in memory for six hours (at most 400 entries) and capped at 8 calls per search and 2,000 calls per process per day. Listings past the cap are `UNDETERMINED`. If eBay rejects the compatibility filter, search retries the parts category without it, and then keywords only. The category is disabled for the process only when a request without the filter is rejected. On Render the API trusts one proxy hop, same as guest advice, so the limit follows the visitor.

SEMA is a second fitment provider behind the same interface. It is disabled unless `SEMA_API_KEY` is set. The implementation is a stub for the SEMA Data API v2 (ACES/PIES) and does not make a request. A SEMA result cannot add the eBay fit badge or drop a listing.

## Saved advisor text

`supabase/migrations/20261202172159_builds_ai_advice.sql` adds nullable `ai_advice` text to `public."Builds"`. Run that file in the Supabase SQL editor for the project in `VITE_SUPABASE_URL`. It is safe to run more than once. On the AI Garage 2 project the column is already present, so the statement changes nothing there. Until it has been run on a project that does not have the column, saving a build still works and simply does not store the advisor text. No new Render environment variables are required for this change.

`supabase/migrations/20261206210000_builds_vehicle_spec.sql` adds nullable `trim`, `body_style`, and `engine` text columns to `public."Builds"`. Run that file in the same SQL editor. It is safe to run more than once. Until it has been run, saving a build still works and keeps those three fields in the browser backup only.

## Frontend environment variables

These are already used by the Vite app. No new frontend variable is required for production. `VITE_API_ORIGIN` is optional and only overrides the API host for a local frontend, including garage advice and parts search. When it is unset, the site calls `https://ai-garage-api.onrender.com`.

| Name | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key. |
| `GARAGE_3D_OWNER_EMAILS` | Optional comma-separated emails allowed to open the 3D Garage. Empty uses the two default owner emails. Vite exposes `GARAGE_3D_*` to the static build. |

## 3D Garage access

The 3D viewer stays behind an Under Construction notice unless the signed-in account is an owner. An owner is an allowlisted email, compared case-insensitively, or a user whose Supabase `app_metadata.role` is exactly `owner`. `user_metadata` is ignored because the account holder can edit it.

When `GARAGE_3D_OWNER_EMAILS` is unset or empty, the allowlist is `jose@projectwebuiltit.com` and `projectwebuiltit@gmail.com`. Set the same variable on the API for `GET /api/garage-3d-access`. That route returns `{ allowed: true }` or `{ allowed: false }` and does not return the allowlist. A signed-in visitor who is not on the static-build allowlist is checked against the API list, so an email added only on the API can still open the viewer. A denial from the API does not remove someone the static build already treats as an owner.

The GLB files in `public/models` are static site assets. The API does not serve them, and there is no model download route to lock. Visitors who are not owners never mount the viewer, so the app does not request those files. A direct request to the static file URL can still download a model.

Saved builds are written to `Builds.upgrade_photo_paths` (a text array) and `Builds.ai_advice`. Upgrade photos stay in recommendation order.

## Scripts

```bash
npm run dev      # Vite frontend
node server.js   # API
npm test
npm run lint
npm run build
```

## React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

### React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

### Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
