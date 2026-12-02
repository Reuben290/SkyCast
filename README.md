<p align="center">
  <img src="assets/mark-192.png" width="96" alt="SkyCast logo" />
</p>

<h1 align="center">SkyCast</h1>

<p align="center">Search any city and read its live weather, pulled from the OpenWeatherMap API.<br/>
Plain HTML, CSS and JavaScript. No frameworks, no build step.</p>

![SkyCast showing the weather in Accra](docs/screenshot-day.png)

## Features

**Core**
- City search that calls the live OpenWeatherMap API with `fetch` + `async/await`
- Temperature, conditions, humidity and wind, with a custom icon for each condition
- A loading state while requests are in flight, and clear messages for unknown cities, bad keys, rate limits and network failures

**Extras**
- **5-day outlook**: daily low/high range bars on one shared scale, so you can compare days at a glance
- **Next 24 hours**: an SVG temperature curve with rain-chance bars, drawn by hand without a chart library
- **°C / °F toggle**: data is cached in metric and converted on screen, so switching units doesn't make another request
- **Use my location**: Geolocation API plus reverse geocoding
- **Theme follows the weather**: page colours shift for clear, cloudy, rain, storm, snow and mist, and switch to a dark palette after local sunset
- **City suggestions** as you type, with arrow-key navigation. Picking one loads by exact coordinates, so Paris, France and Paris, Texas don't get mixed up
- **Instrument-style readouts**: dew point and a comfort label, a wind compass with Beaufort description, a barometer strip, and a sunrise/sunset arc showing how much daylight is left
- **City-local clock**: times show in the searched city's timezone, not yours
- **Shareable links**: the current city is kept in the URL (`?city=Accra,GH`)
- Recent searches, a `/` shortcut to jump to search, auto-refresh when data is more than 10 minutes old, `prefers-reduced-motion` support, and a responsive layout down to phone width

![Night theme during a thunderstorm](docs/screenshot-night.png)

## Running it locally

1. Get a free API key at [openweathermap.org](https://home.openweathermap.org/api_keys). New keys can take up to an hour to activate.
2. Copy the config template and paste your key into it:
   ```bash
   cp config.example.js config.js
   ```
3. Open `index.html` in a browser, or serve the folder with any static server (for example the VS Code Live Server extension).

If there's no `config.js`, the app asks for a key on first search and stores it in that browser's `localStorage`.

### About the API key

`config.js` is listed in `.gitignore`, so the key is never committed. In any front-end-only app, though, the key still reaches the browser and anyone can read it in the network tab. For a production app the usual fix is a small server or serverless function that calls the API on the browser's behalf.

## Project structure

```
index.html          markup and page skeleton
css/styles.css      design tokens, weather themes, layout
js/api.js           every OpenWeatherMap request and its error handling
js/icons.js         hand-drawn SVG icon set and condition-code mapping
js/app.js           state, rendering, search, chart, forecast, settings
config.example.js   template for your local config.js
```

## Design notes

The look comes from the logo: cream graph paper, charcoal ink, a mustard sun and slate-blue rain. I wanted it to read like a field notebook or weather-station log rather than a stock dashboard template, so it uses monospace labels, thin rules instead of heavy cards, and line-drawn icons in the same stroke style as the logo.

Fonts: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono).

## Built with

HTML5 · CSS3 (custom properties, grid, `color-mix`) · JavaScript (ES2020+) · [OpenWeatherMap API](https://openweathermap.org/api)
