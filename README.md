# Transit Rostock (`dev.ruffledgoose.transit-rostock`)

Live departure board for Rostock on the BUSY Bar (RSAG, S-Bahn and regional trains in the Rostock area), powered by the free `api.transitous.org` MOTIS API — no API key required.

## Features

- **Two configurable stops** in the Bar Web-UI Settings (`Stop 1` default: `Steintor`, `Stop 2` default: `Doberaner Platz`, leave `Stop 2` empty for a single stop).
- **Color-coded line badges:** Tram (blue), Bus (purple), S-Bahn/Rail (green), Ferry (teal).
- **Vertical departure dots** + scrolling destination + live `NOW` / `Xm` countdown + delay indicator (`+2m`) or departure clock.
- **Back display (160×80):** Shows the stop name and the next 4 departures at a glance.

## Controls

- **Dial:** Scroll through the next 6 departures
- **OK:** Switch between Stop 1 and Stop 2
- **Start:** Force immediate refresh
- **Back:** Exit app

## Settings (web UI of the bar)

| Field | Meaning |
|---|---|
| Stop 1 | Name of the first stop, e.g. `Steintor` |
| Stop 2 (optional) | Name of the second stop; empty = single stop |
| Refresh interval (sec) | How often departures are reloaded (15 to 120, default 30) |

Enter the stop name without the city (`Steintor`, `Hbf`, `Warnemünde`). The search is limited to stops within 30 km of Rostock, so a name that also exists in other cities always finds the Rostock stop. The bar shows `NOT FOUND` if there is no such stop near Rostock.

## Privacy

The app only sends the stop names you entered and the stop IDs it finds to `api.transitous.org`. No account, no API key, nothing else leaves the bar.

## Build & Install

Requires Node 24 (`nvm use 24`) and BUSY Bar connected via USB.

```sh
cd apps/transit
npm install
npm run typecheck
npm run build
npm run app:install
npm run app:run
```
