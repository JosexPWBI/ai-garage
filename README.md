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

These are set on the API service. Do not commit the values. If `EBAY_APP_ID` or `EBAY_CERT_ID` is missing, the route returns 503.

Query parameters are `year`, `make`, `model`, and `part`. Each value is length-limited. The API requests an application token (`scope` `https://api.ebay.com/oauth/api_scope`), keeps that token in memory, and refreshes it shortly before `expires_in`. Search uses marketplace `EBAY_US` and a keyword built from the year, make, model, and part, scoped to eBay Motors parts and accessories when that category is accepted. A free-text part does not map to one fitment leaf category, so the compatibility filter is not sent. The response is a short list of title, price, condition, image, item URL, seller, and shipping.

Each IP can search 20 times per hour. The process also stops at 1,500 searches per day. Both counters are in memory and reset when the process restarts. On Render the API trusts one proxy hop, same as guest advice, so the limit follows the visitor.

## Saved advisor text

`supabase/migrations/20261202172159_builds_ai_advice.sql` adds nullable `ai_advice` text to `public."Builds"`. Run that file in the Supabase SQL editor for the project in `VITE_SUPABASE_URL`. It is safe to run more than once. On the AI Garage 2 project the column is already present, so the statement changes nothing there. Until it has been run on a project that does not have the column, saving a build still works and simply does not store the advisor text. No new Render environment variables are required for this change.

## Frontend environment variables

These are already used by the Vite app. No new frontend variables are required.

| Name | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key. |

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
