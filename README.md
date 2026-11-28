# Part Tracker
A personal-use project I made because I was tired of constantly checking Ouedkniss for PC parts. 

![An example Screenshot](screenshot.png)

Collects GPU/CPU/SSD/RAM listings (can easily be expanded to include other categories), only accepts those with delivery, removes those with no price listings, and has further quality of life features, as well as a music player. 

Synthwave-ish theme because I like the vibe (and GTA 6 just came out)

**AI was used in moderation for things I couldn't be bothered to do (like the CSS).**

## Quick start (Windows)
Double-click **`Start Part Tracker.bat`**. It checks for Node.js, installs everything on the first run, starts the server and opens your browser. If the tracker is already running it just opens the browser. Close its window (or press Ctrl+C) to stop. Check `config.json` to change the port.

## Manual start (needs Node 18+)

    npm install
    npx playwright install chromium
    npm start

    open http://localhost:3000

## Reminder for future me (or for you, if you'd like.)
- `config.json` -> Ouedkniss category URLs as well as a few other misc options.
- `prices.json` -> reference USD prices + the DZD-per-dollar rate.