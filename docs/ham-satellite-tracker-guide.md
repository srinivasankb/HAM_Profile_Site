# HAM Satellite Tracker Guide (`/sat`)

A client-side **Amateur Radio Satellite Tracker & Doppler Calculator** built for VHF/UHF FM, APRS, SSTV, Linear/SSB, and CW satellite operating — on desktop, tablet, and mobile.

---

## Core Features

- **Live SGP4 Pass Predictions**: Computes upcoming and in-progress passes for active amateur satellites using CelesTrak TLE data, automatically filtering out completed passes.
- **Universal Timezone Support (`Local | UTC`)**: Switch between your browser's local timezone and UTC in one click; every pass table, status ribbon, simulator clock, planner, and alert follows your selection.
- **Interactive Ground Track Map**: Leaflet world map with seamless horizontal wrapping, `Pass` and `Live` modes, day/night terminator overlay, `Full track` global zoom-out, `Fit pass`, and `QTH` centering.
- **Sky Plot · Compass with Degree Markings**: Polar azimuth (`0°–360°`, 30° ticks) and elevation (`30°`, `60°`) dial showing `AOS`, `TCA`, `LOS`, and a live moving satellite dot during active passes. Supports mobile **Live compass** rotation.
- **Amateur Radio & Doppler Engine (SatNOGS DB)**: Active amateur-band transponders synced from SatNOGS DB, with real-time and pass-based (`AOS → TCA → LOS`) 3D slant-range Doppler shift calculations and an **RX Downlink / TX Uplink** visual curve toggle.
- **5-Step HT Doppler Memory & CHIRP `.csv` Export**: Auto-generates the classic 5-channel FM HT memory bank (`AOS`, `APP`, `TCA`, `REC`, `LOS`) with short satellite-prefix names (e.g. `ISS-1`…`ISS-5`, `SO50-1`…`SO50-5`) and CTCSS tones.
- **Pass Simulator**: Rehearse any upcoming pass before AOS with Play/Pause (`1×`, `5×`, `10×`, `30×`), timeline scrubbing (`AOS / TCA / LOS`), synchronized map & sky compass animation, and live simulated RX/TX Doppler frequencies.
- **Multi-Satellite "Next Up" Session Planner**: Combined chronological pass feed across multiple favorite satellites (`6h`, `12h`, `24h`).
- **Pass Alerts & Calendar Integration**: 5-minute pre-AOS audio chime + browser notifications, plus an **Add to Calendar** modal supporting **Google Calendar**, **Outlook Calendar**, and **Apple / Other (`.ics`)** with an optional saved preference.

---

## Step-by-Step How to Use

### 1. Set Your Observer QTH & Elevation Mask
1. Click **`Settings`** (or the QTH coordinate pill) in the top command bar.
2. Choose your location method:
   - **`Use GPS`**: Auto-fills latitude, longitude, and **GPS altitude** (when provided by your device) for improved horizon and slant-range accuracy.
   - **`Coords`**: Enter latitude and longitude manually.
   - **`Grid`**: Enter a 4- or 6-character Maidenhead grid square (e.g. `MK68`).
   - **`Station`**: Pick a preset station.
3. Set your **Elevation mask** (`Minimum` / `Maximum`, e.g. `10°–90°`) to filter out low passes blocked by buildings or terrain.
4. Click **`Done`** (or press `Esc`).

### 2. Select a Satellite & Read the Pass List
1. Click any popular satellite pill (`ISS`, `SO-50`, `AO-91`, `AO-92`, `RS-44`, `AO-07`, `FO-29`, `AO-27`) or use the adjacent **Search** box to find any satellite by AMSAT name, CelesTrak name, or NORAD ID.
2. Toggle **`Local | UTC`** in the top bar to display all times in your local timezone or UTC.
3. Click any row in the **Passes** table (or use keyboard `↑` / `↓`, `Home`, `End`, `PageUp`, `PageDown`) to inspect that pass:
   - **`Max`**: Peak elevation at TCA.
   - **`AOS / LOS / TCA`**: Acquisition of Signal, Loss of Signal, and Time of Closest Approach.
   - **`Dur`**: Pass duration.
   - **`Az`**: Azimuth at `AOS / TCA / LOS`.
   - **Sun / Moon icon**: Local daylight or night at TCA.
4. Click the **status ribbon** during an active pass (`inPass`) to jump straight to **Live** mode, or when waiting to jump to the next upcoming pass.

### 3. Track on the Map & Sky Compass
- **`Pass` mode**: Displays the selected pass ground track, AOS/TCA/LOS markers, and sky arc.
- **`Live` mode**: Tracks the satellite's current position in real time with trail and ahead orbit segments.
- **Map toolbar**:
  - **`Fit pass`**: Frames the selected pass track.
  - **`Full track`**: Zooms out to view the complete global orbit track.
  - **`QTH`**: Centers the map on your observer location.
- **Sky plot · compass**:
  - Shows azimuth degrees (`N 0°`, `45°`, `90°`, `135°`, `S 180°`, `225°`, `270°`, `315°`) and elevation rings (`30°`, `60°`).
  - During an active pass (or simulation), a blue dot shows the satellite's exact live `az° / el°`.
  - On mobile devices, tap **`Live compass`** to rotate the sky dial with your phone's heading.

### 4. View Radio Frequencies, Doppler & Export CHIRP `.csv`
1. Above the map, the **Radio Summary bar** shows your active channel's RX/TX frequencies, PL tone, and mode chips (`Voice`, `APRS`, `SSTV`, `Data`).
2. Click **`Radio & Doppler`** (or any mode chip) to open the full Radio & Doppler modal.
3. Select the exact channel you want to work via the **Active radio / channel** dropdown or by clicking any transmitter card — your chosen channel stays synced in the summary bar above the map.
4. Under **`Doppler Curve`**:
   - Use the **`RX Downlink` / `TX Uplink`** toggle to view exact calculated AOS, TCA, and LOS frequencies and kHz shifts.
   - **RX (Downlink)** starts higher (`+Δf`) at AOS and tunes **down** across the pass.
   - **TX (Uplink)** starts lower (`−Δf`) at AOS and tunes **up** across the pass.
5. Under **`5-Step HT & CHIRP`**:
   - Set **Start slot** and **Tuning step** (`5 kHz` standard HT, `2.5 kHz`, or exact `1 Hz`).
   - Click **`CHIRP .csv (5 ch)`** to download a ready-to-import CHIRP file with short channel names (e.g. `ISS-1`…`ISS-5`), `Duplex=split`, TX offset, and CTCSS tone.
   - Click **`Multi-sat CHIRP…`** to batch multiple satellites into a single CHIRP `.csv`.

### 5. Rehearse a Pass with the Simulator
1. Select any upcoming pass and click **`Simulator`** next to `Pass | Live`.
2. Press **`Play`** (choose `1×`, `5×`, `10×`, or `30×` speed) or drag the timeline slider between **`AOS`**, **`TCA`**, and **`LOS`**.
3. Watch the exact simulated clock (`Local` or `UTC`), sub-satellite coordinates, `El / Az / Range`, moving map marker, moving Sky compass dot, and real-time simulated RX/TX Doppler frequencies update together.

### 6. Plan Multi-Satellite Sessions, Alerts & Calendar Events
- **Next Up Planner**: Click **`Next Up`** in the top bar to view a combined chronological pass list across your favorite satellites (`Next 6h / 12h / 24h`). Add/remove birds with pills or search, click **`Track`** on any pass to jump straight to it on the main screen, or click **`← Back to <SAT>`** to return.
- **5-Minute Pre-AOS Alerts**: Click the **Bell** icon in the **Passes** header or **Next Up** planner to arm an alert. While `/sat` is open, it plays a 2-tone audio chime and triggers a browser notification 5 minutes before AOS.
- **Add to Calendar**: Click any **Calendar** icon to open the **Add to Calendar** modal and choose:
  - **Google Calendar** (opens pre-filled event in browser or Android app)
  - **Outlook Calendar** (opens pre-filled event in Outlook Web)
  - **Apple Calendar / Other (`.ics`)** (downloads standard `.ics` file with 5-minute reminder)
  - Check **"Remember my choice for future passes"** to skip the modal on future clicks (resettable anytime in **Next Up → Alerts & Calendar**).

---

## Technical Notes

- **Doppler Accuracy**: Range rate \(\dot{\rho}\) is computed via centered finite differences (\(\Delta t = 1\text{ s}\)) of 3D Earth-Centered Fixed (ECF) slant range (`satellite.js` SGP4 + GMST Earth rotation + WGS-84 observer lat/lon/altitude). Downlink uses \(f_{\text{rx}} = f_0(1 - \dot{\rho}/c)\) and uplink uses \(f_{\text{tx}} = f_0(1 + \dot{\rho}/c)\), accurate to **< 0.5 Hz** on 2 m / 70 cm amateur bands.
- **Transmitter Data**: Synced at build time from **SatNOGS DB** (`scripts/sync-sat-transmitters.mjs` → `public/sat-transmitters.json`) and filtered to active amateur-band transponders.
- **TLE Fallback**: Live **CelesTrak** amateur JSON in the browser; if blocked (e.g. HTTP 403), the app loads **`/sat-catalog-fallback.json`** from this site. That file is refreshed on each build and daily via GitHub Actions from **[AMSAT daily bulletin](https://www.amsat.org/tle/daily-bulletin.txt)** (`data/sat-amsat-daily-bulletin.txt` + parsed JSON). AMSAT cannot be fetched cross-origin from the browser.
- **Frequency snapshot**: **`/sat-transmitters.json`** (SatNOGS DB downlink/uplink) is updated in the same daily workflow, filtered to NORAD IDs in the bundled TLE catalog so passes and freqs stay aligned when CelesTrak is blocked.
- **Keyboard Shortcuts**:
  - `↑` / `↓` — Previous / Next pass (when pass list is focused)
  - `Home` / `End` — First / Last pass
  - `PageUp` / `PageDown` — Jump 5 passes
  - `Esc` — Close any open modal
