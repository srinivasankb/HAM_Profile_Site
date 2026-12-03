# VU35KB | Amateur Radio Explorer

A high-performance, static-site generated (SSG) portal for **VU35KB** (Srinivasan KB), a newcomer exploring the world of Amateur Radio and QRP operations from Bangalore, IN.

🌐 **Live at**: [https://ham.srinikb.in/](https://ham.srinikb.in/)

## 🚀 Features

- **Personal Portal**: High-level introduction and bio on the homepage.
- **Radio Journal**: A lightweight blog system using Markdown and Astro Content Collections.
- **Station Dashboard**: Real-time telemetry for operating locations including local/UTC times, solar countdowns (sunrise/sunset), and dynamic status indicators.
- **India Band Plan Tool**: A fully interactive, modern visualization of the National Frequency Allocation Plan (NFAP). Includes visual spectrum scaling, Voice/CW/Digital mode filters, side-by-side Restricted vs. General grade comparison, and beautiful printable shack charts.
- **Echolink Live Status**: Integrated realtime status for **VU35KB** (Node: 526521) with signal animations and session-level caching for performance.
- **Event Roadmap**: Automated event tracker with distance-to-event countdowns, country flags, and "Happening Now" status badges for upcoming HAM meets.
- **Resource Library**: A curated collection of HAM radio guides, frequency charts, and technical resources.
- **Maidenhead Grid Explorer**: Interactive tool to visualize grid square boundaries and locate coordinates with "click-to-copy" convenience.
- **Live APRS Map**: Self-hosted `VU35KB*` tracking from APRS-IS (no aprs.fi); local worker + `/api/aprs.json` + Leaflet embed at `/aprs`.
- **PWA Ready**: Manifest support and optimized for high-performance experience on all devices.
- **Responsive Design**: Modern, high-density layout featuring elegant desktop and mobile navigation.
- **Privacy First**: License validity simplified for privacy; visit tracking via Plausible Analytics.

## 🛠️ Tech Stack

- **Framework**: [Astro v6](https://astro.build/) (Static Site Generation)
- **UI Components**: React (Island architecture for maps and interactive tools)
- **Styling**: Vanilla CSS (Custom Design System)
- **Interactive Tools**: 
  - **Maps**: React Leaflet
  - **Icons**: Lucide React
  - **Comments**: Giscus (GitHub Discussions)
- **Analytics**: Plausible Analytics (Privacy-focused tracking)
- **RSS**: @astrojs/rss

## 📊 Data Management & Configuration

The portal uses a **JSON-driven architecture**, allowing you to update almost all site content without editing code. All data files are located in `src/data/`.

### 🪪 Global Profile (`profile.json`)
Managed your identity, social links, and SEO metadata.
```json
{
  "callsign": "VU35KB",
  "name": "Srinivasan KB",
  "social": { "twitter": "srinikb", "github": "srinivasankb" },
  "analytics": { "domain": "ham.srinikb.in" }
}
```

### 🗺️ Operating Stations (`stations.json`)
Configure your home stations and portable locations.
```json
{
  "id": "bangalore",
  "name": "Bangalore",
  "lat": 12.8720, "lon": 77.6734,
  "grid": "MK82uu"
}
```

### 🛠️ Hardware & Rigs (`hardware.json`)
Manage your primary radio and your accessories collection.
```json
{
  "primary": {
    "name": "Alinco DR 735T",
    "category": "Dual Band VHF/UHF Transceiver",
    "specs": ["2m/70cm", "Dual Band J Pole Antenna", "Base Station"],
    "status": "Active"
  },
  "handhelds": [
    {
      "name": "Baofeng M13 Pro",
      "category": "Handheld Transceiver",
      "specs": ["2m/70cm", "QRP Operation", "Mobile Ready"],
      "status": "Active"
    },
    {
      "name": "Baofeng UV-5R Mini",
      "category": "Handheld Transceiver",
      "specs": ["2m/70cm", "Compact Form Factor", "Field Backup"],
      "status": "Active"
    }
  ],
  "accessories": [
    { "name": "Nagoya NA-771", "details": "High Gain Whip Antenna" },
    { "name": "UV-K5 Battery", "details": "1600mAh Spares" }
  ]
}
```

### 🗓️ Event Roadmap (`events.json`)
The dashboard automatically calculates the status based on `startDate` and `endDate`.
```json
[
  {
    "id": "hamfest-2026",
    "name": "Hamfest India 2026",
    "location": "Mangaluru, India",
    "countryId": "in",
    "venue": "NITK Surathkal",
    "startDate": "2026-11-28",
    "endDate": "2026-11-29",
    "url": "https://hfi2026.nitk.ac.in/"
  }
]
```

### 📡 India Band Plan (`india-bands.json`)
The core data source for the interactive India Amateur Radio Band Plan tool. Contains the NFAP metadata, comprehensive spectrum allocations, mode usage (Voice, Digital, CW), and specific license grade privileges (Restricted vs. General).

```json
{
  "meta": {
    "planName": "National Frequency Allocation Plan",
    "bandPlanYear": "2025"
  },
  "bands": [
    {
      "band": "20 Meters",
      "type": "HF",
      "freq": "14.000 to 14.350 MHz",
      "usage": "Primary global DX band. Good daytime and evening propagation.",
      "allocation": "Primary"
    }
  ]
}
```

### 📔 Radio Journal (Blog Posts)
Journal entries are managed as Markdown files in `src/content/blogs/`.
```markdown
---
title: "Understanding Maidenhead Grid Squares"
description: "A deep dive into how radio operators locate themselves globally."
date: 2026-03-05
unlisted: false
---
Your technical notes or journal content goes here...
```

### 🧭 Navigation & Icons (`navigation.json`)
You can add new menu items by providing a name, path, and icon.
```json
[
  { "name": "New Page", "path": "/new", "icon": "PlusCircle" }
]
```
> [!TIP]
> Icon names must match [Lucide React](https://lucide.dev/icons) keys (e.g., `MapPin`, `Activity`, `HardDrive`).

## ⚡ Development

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Run dev server**:
   ```bash
   npm run dev
   ```

3. **Build local static site**:
   ```bash
   npm run build
   ```

4. **Live APRS on a VPS** (run the collector beside the Astro Node server):
   ```bash
   # APRS-IS filter must be prefix p/VU35KB (buddy b/VU35KB does not match VU35KB-13).
   # Worker listens on rotate.aprs2.net + asia.aprs2.net; shack beacon ~every 15 min.
   # Terminal / process 1: ingest from APRS-IS into ./data/vu35kb-beacons.json
   npm run aprs:worker

   # Terminal / process 2: SSR build with /api/aprs.json (requires @astrojs/node)
   npm run build && node ./dist/server/entry.mjs
   ```

   **PM2** (API backend on `127.0.0.1:4321` — required if Caddy proxies `/api` or the whole site):
   ```bash
   npm run build
   pm2 start ecosystem.config.cjs
   pm2 save
   ```

   Public map: [/aprs](https://ham.srinikb.in/aprs) · embed: `/aprs-embed` · JSON API: `/api/aprs.json`.

   **Production Caddy (pick one):**

   1. **Docker** — container serves the site on port 80; publish to the host as `4321`:
      ```bash
      docker compose up -d --build
      ```
      Host Caddy:
      ```caddy
      ham.srinikb.in {
          reverse_proxy 127.0.0.1:4321
      }
      ```

   2. **PM2 + static files on the host** — HTML from `dist/client/`, Node only for `/api/*` (see `docker/Caddyfile`). Set `HAM_ROOT` to your build output, e.g. `/var/www/ham-profile/dist/client`.

   **502 Bad Gateway:** Caddy is reaching a dead upstream. Usually `127.0.0.1:4321` has nothing listening — start `pm2 start ecosystem.config.cjs` or `docker compose up -d`. Check with `curl -sI http://127.0.0.1:4321/` or `curl -s http://127.0.0.1:4321/api/aprs.json`.

   **Wrong Caddy page / empty site:** With `@astrojs/node`, static files live in `dist/client/`, not `dist/`. Do not use Caddy `root * /…/dist` without `/client`.

5. **Add a Blog Post**:
   Create a new `.md` file in `src/content/blogs/`. The homepage and journal list will update automatically.

## 73 de VU35KB
Wishing you clear skies and 5/9 signals. Happy DXing!
