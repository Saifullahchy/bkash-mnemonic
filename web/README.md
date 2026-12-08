# Offer site (web)

Next.js site for visitors: live offers, login by phone number, personal share links and the
shared-link page (`/s/{code}`).

```bash
npm install
npm run dev          # http://localhost:3000 (the API must be running)
npm run build && npm start
npm run typecheck && npm run lint
```

- `src/app` routes, `src/features/<feature>` components, hooks and API calls, `src/components` shared UI.
- `src/app/api/v1/[...path]` forwards browser calls to the API, so cookies stay first-party.
- Page data is fetched on the server (`src/lib/api/server.ts`); personal data in the browser with RTK Query.
- Desktop width: `--page-width` in `src/app/globals.css`.
- Languages (English, Bangla): interface text lives in `src/lib/i18n/dictionaries/{en,bn}.ts`; add every new string to both. The header's BN / ENG toggle saves a `lang` cookie; `src/proxy.ts` serves each page from `src/app/[lang]` in that language without changing the address. Server Components read it with `getI18n()`, client components with `useI18n()`. Campaigns, banners and terms come from the API in the page's language: the server-side fetches and the activity query add `?lang=bn` with `withLocale()`, and the API returns the Bangla version entered in the admin panel or, where there is none, the default text. Components show API content as it comes and never pick a language themselves.

Environment variables, secrets and deployment: see the [main README](../README.md).
