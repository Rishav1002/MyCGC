# My CGC

**A faster and cleaner UI built on top of the CGC University, Mohali ERP Portal.**

[Next.js 15](https://www.google.com/search?q=https%3A%2F%2Fnextjs.org%2F)
[React 19](https://www.google.com/search?q=https%3A%2F%2Freact.dev%2F)
[TypeScript](https://www.google.com/search?q=https%3A%2F%2Fwww.typescriptlang.org%2F)
[Tailwind CSS v4](https://www.google.com/search?q=https%3A%2F%2Ftailwindcss.com%2F)

---

## Overview & Key Features

- **Clean Sign-In & Interactive Start Tour:** Fast login card with **Try Live Demo** and a 5-step interactive **Start Tour** modal (also accessible from the **More** tab) sharing a single zero-PII demo dataset, plus a **Privacy & Legal** sheet.
- **Today Workspace:** Live schedule cards where the active lecture expands in real time with **Marked Present / Absent / Unmarked** status, paired with an Attendance overview card, full-height desktop **Up-Coming Exams** countdown, smart empty states, and campus Events.
- **Attendance Analytics & Simulator:** Standing ring gauge with `Live` vs. `ERP` data switching, up to 2 decimal places, Total Days held/elapsed, **Subject-Wise** & **Attendance Progress** trend charts, and a per-subject **What-If Simulator** with sticky live delta strip.
- **Schedule & Integrated Lecture Log:** Single-row Monday–Sunday Day timeline and Week Grid views with a centered pop-out **Select Date** calendar to inspect any date's attendance log on the timeline, plus a **Safe to Bunk** impact planner showing exact subject-wise and total attendance drops.
- **Results, Fees & Academic Hub:** Student identity card, mentor contact, **Results** (left-ring **Obtained + SGPA** summary, **Semester SPI / CPI Trend**, and **Provisional Final Result**), **Up-Coming Exams**, **Fees** ledger, **Academic** (**Syllabus** & **Assignments** with search and clear Assigned/Due date chips), **Events & Notices**, and **Settings** (including single-tap full **Sync Now**).
- **Airy Light + Liquid Glass UI:** Translucent surfaces, Light / Dark / System themes, mobile horizontal swipe & touch dock scrubbing, desktop keyboard shortcuts (`>= 1024px`), and IndexedDB offline caching.

---

## Screenshots

| Mobile Today | Desktop Today | Attendance Analytics |
| :---: | :---: | :---: |
|  |  |  |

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
    ├── components/            # UI views (Today, Attendance, Schedule, Exams, Hub, TourModal, LegalPrivacySheet, Charts, Logo)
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
2. Import the project in [Vercel](https://www.google.com/search?q=https%3A%2F%2Fvercel.com).
3. Add the `SESSION_SECRET` environment variable (any random 32+ character hex string, e.g. from `openssl rand -hex 32`) so encrypted `HttpOnly` session cookies persist across serverless cold starts.
4. Deploy (`vercel.json` is preconfigured for the `bom1` region).

---

## Privacy & Disclaimer

ERP credentials are sealed on the server using AES-256-GCM into a browser-scoped `HttpOnly` session cookie and forwarded strictly over HTTPS (`*.cgc.ac.in`) during live sync. No external database stores student passwords or academic records, and logging out clears both the session cookie and local browser cache.

This is an unofficial student-built read-only dashboard for `student.cgc.ac.in`.

---

## License

Released under the [MIT License](https://www.google.com/search?q=LICENSE).
