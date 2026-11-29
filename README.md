# My CGC

**Structured Student Dashboard with an improved UI.**

[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss)](https://tailwindcss.com/)

---

## Overview & Key Features

- **Today Workspace:** Live schedule cards where the active lecture expands in real time, paired with an Attendance summary card, Up-Coming Exams countdown, and campus Events.
- **Attendance Analytics & Simulator:** Standing ring gauge with `Live` vs. `ERP` data switching, up to 2 decimal places (`90.17%`), Total Days held/elapsed, interactive date-picker **Lecture Log**, **Subject-Wise** & **Attendance Progress** trend charts, and a per-subject **What-If Simulator**.
- **Schedule (Weekly Timetable):** Monday–Sunday Day card list and Week Grid views with room and full faculty name resolution.
- **Profile & Campus Hub:** Student identity card, mentor contact, Exam **Results**, **Up-Coming Exams**, **Fees** ledger, **Academic** progress/assignments/e-content notes with authenticated file downloads, **Events & Notices**, and **Settings**.
- **Airy Light + Liquid Glass UI:** Translucent surfaces, Light / Dark / System themes, mobile horizontal swipe & touch dock scrubbing, desktop keyboard shortcuts (`>= 1024px`), and IndexedDB offline caching.

---

## Screenshots

| Mobile Today | Desktop Today | Attendance Analytics |
| :---: | :---: | :---: |
| ![Mobile Today](docs/screenshots/mobile-today.png) | ![Desktop Today](docs/screenshots/desktop-today.png) | ![Attendance Analytics](docs/screenshots/attendance.png) |

---

## Tech Stack & Project Structure

- **Framework:** Next.js 15 (App Router, Route Handlers) & React 19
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
    ├── components/            # UI views (Today, Attendance, Schedule, Exams, Hub, Charts, Logo)
    ├── lib/                   # ERP client, AES-GCM cookie session, parsers, math, formatters, storage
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
3. Add the `SESSION_SECRET` environment variable (any random 32+ character hex string, e.g. from `openssl rand -hex 32`) so encrypted `HttpOnly` session cookies persist across serverless cold starts.
4. Deploy (`vercel.json` is preconfigured for the `bom1` region).

---

## Privacy & Disclaimer

ERP credentials are sealed on the server using AES-256-GCM into a browser-scoped `HttpOnly` session cookie and forwarded strictly over HTTPS (`*.cgc.ac.in`) during live sync. No external database stores student passwords or academic records.

This is an unofficial student-built dashboard for `student.cgc.ac.in`.

---

## License

Released under the [MIT License](LICENSE).
