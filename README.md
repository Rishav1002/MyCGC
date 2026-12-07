# My CGC

**A faster and cleaner UI built on top of the CGC ERP Portal.**

[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)

---

## Overview & Key Features

- **Clean Sign-In & Interactive Start Tour:** Fast login card with **Try Live Demo** and a 6-step interactive **Start Tour** modal (Live Attendance, What If, Privacy, Date-Wise Log, Attendance Progress, and ERP Overview—also accessible from the **More** tab) sharing a single zero-PII demo dataset, plus a **Privacy & Legal** sheet.
- **Today Workspace:** Live schedule cards where the active lecture expands in real time with **Marked Present / Absent / Unmarked** status, paired with an Attendance overview card, full-height desktop **Up-Coming Exams** countdown, smart empty states, and campus Events.
- **Attendance Analytics & Simulator:** Standing ring gauge with `Live` vs. `ERP` data switching, up to 2 decimal places, Total Days held/elapsed, **Subject-Wise** & **Attendance Progress** trend charts, and a per-subject **What-If Simulator** with sticky live delta strip.
- **Log (Schedule & Date-Wise Attendance):** Single-row Monday–Sunday Day timeline and Week Grid views with a centered pop-out **Select Date** calendar to inspect any date's attendance log directly on the timeline, plus an impact-only **Safe to Bunk** planner showing exact subject-wise and total attendance drops.
- **Results, Fees & Academic Hub:** Student identity card, mentor contact, **Results** (left-ring **Obtained + SGPA** summary, **Semester SPI / CPI Trend**, and **Provisional Final Result**), **Up-Coming Exams**, **Fees** ledger, **Academic** (**Syllabus** & **Assignments** with search and Assigned/Due date chips), **Events & Notices**, **More** (**Sync Now**), and **Settings** (custom numeric **Attendance Target** + presets, theme, session verification, and **Privacy & Legal**).
- **Airy Light + Liquid Glass UI:** Translucent surfaces, Light / Dark / System themes, mobile horizontal swipe & touch dock scrubbing, desktop keyboard shortcuts (`>= 1024px`), and IndexedDB offline caching.

---

## Screenshots

| Mobile Today | Desktop Today | Attendance Analytics |
| :---: | :---: | :---: |
| ![Mobile Today](docs/screenshots/mobile-today.png) | ![Desktop Today](docs/screenshots/desktop-today.png) | ![Attendance Analytics](docs/screenshots/attendance.png) |

---

## Tech Stack & Project Structure

- **Framework:** Next.js 15 (App Router, Route Handlers) & React 19
- **Languages:** TypeScript 5, HTML5, CSS3
- **Styling:** Tailwind CSS v4 + CSS custom properties (`src/app/globals.css`)
- **ERP Integration:** Server-side `fetch` cookie jar + `cheerio` HTML parsers (`src/lib/erp/`)
- **Client Cache:** `idb-keyval` (IndexedDB) + `localStorage` preferences (`src/lib/storage.ts`)
- **Icons & Fonts:** `lucide-react`, `Bricolage Grotesque`, `Instrument Sans`

```text
├── public/
│   ├── favicon.ico            # Multi-resolution ICO favicon
│   └── icon-192.png           # PWA / Apple touch icon
└── src/
    ├── app/
    │   ├── api/portal/        # Authenticated ERP proxy routes (sync, batch, verify, download, logout)
    │   ├── login/             # Sign-in page (My CGC - Sign In)
    │   ├── globals.css        # Design tokens & motion utilities
    │   ├── icon.svg           # Dynamic vector favicon
    │   ├── layout.tsx         # Fonts, metadata, theme boot script
    │   ├── manifest.ts        # Web App Manifest
    │   └── page.tsx           # Workspace entry
    ├── components/            # UI views (Today, Attendance, Routine/Log, Exams, Hub, TourModal, LegalPrivacySheet, Charts, Logo)
    ├── lib/                   # ERP client, AES-GCM cookie session, parsers, demo-data, math, formatters, storage
    └── types/portal.ts        # Shared TypeScript interfaces
```

---

## Local Development & Deployment

### Local Development

```bash
npm install
cp .env.example .env.local   # Optional: set SESSION_SECRET
npm run dev
```

Open `http://localhost:3000`.

### Production Build

```bash
npx tsc --noEmit
npm run build
npm run start
```

### Vercel Deployment

1. Push this repository to GitHub.
2. Import the project in [Vercel](https://vercel.com).
3. Add the `SESSION_SECRET` environment variable (any random 32+ character hex string, e.g. from `openssl rand -hex 32`) so `HKDF-SHA256`-derived AES-256-GCM keys and `HttpOnly` session cookies persist across serverless cold starts. Optionally configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for distributed rate limiting and revocable server-side ERP cookie sessions.
4. Deploy (`vercel.json` is preconfigured for the `bom1` region).

---

## Privacy & Disclaimer

My CGC operates with zero server database and never stores student records or credentials in `localStorage`, `sessionStorage`, or `IndexedDB`. On sign-in, session credentials and upstream ERP cookies are encrypted server-side using AES-256-GCM (`HKDF-SHA256` key derivation from `SESSION_SECRET`) inside a strict `HttpOnly; SameSite=Lax; Secure` cookie (with a 30-day TTL when "Keep me signed in" is enabled, or backed by a revocable 256-bit Upstash Redis session ID when configured). Requests reuse the cached `CGCAuth` cookies first and silently re-authenticate once over HTTPS (`*.cgc.ac.in`) only when the upstream ~20-minute IIS session expires. Logging out immediately revokes the session cookie (and Redis key) and clears local IndexedDB caches.

This is an unofficial student-built read-only dashboard for `student.cgc.ac.in`.

---

## License

Released under the [MIT License](./LICENSE).
