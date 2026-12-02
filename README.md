# AI Garage

React frontend and Express API for the Project We Built It garage advisor. The frontend and API are separate Render services. Supabase handles sign-in and saved builds. The API calls the OpenAI Responses API.

## API environment variables

Set these on the API service (`server.js`, Render service `ai-garage-api`). Do not commit values.

| Name | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Project URL, the same value as the frontend `VITE_SUPABASE_URL`, with no path. The API uses it to verify the signed-in user's access token. |
| `SUPABASE_ANON_KEY` | Yes | The anon key, the same value as `VITE_SUPABASE_ANON_KEY`. Used only to verify tokens with Supabase Auth. This is not a service-role key. |
| `CORS_ORIGIN` | Yes | Browser origins allowed to call the API. On Render set `https://ai-garage.onrender.com`. Add another origin after a comma when you also call the API from local Vite, for example `https://ai-garage.onrender.com,http://localhost:5173`. No trailing slash. If this is unset, browsers are blocked. |
| `OPENAI_API_KEY` | Yes | Existing key for the Responses API. |
| `PORT` | No | Render sets this. Local default is `3001`. |

`POST /api/garage-advice` accepts a signed-in `Authorization: Bearer <supabase access token>`. Each signed-in user can request advice 10 times per 10 minutes. A visitor with no session can request advice 5 times per API process, tracked by IP, and then has to sign in. The browser also counts those 5 visits. Both counters live in memory or local storage and reset when the process restarts or site data is cleared. On Render the API trusts one proxy hop so the guest IP is the visitor, not the load balancer.

Build notes from the form are sent with the advice request, capped at 2,000 characters, and treated as context about the car.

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
