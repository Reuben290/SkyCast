<p align="center">
  <img src="assets/mark-192.png" width="96" alt="SkyCast logo" />
</p>

<h1 align="center">SkyCast</h1>

<p align="center">Search any city and read its live weather, pulled from the Open-Meteo API. No sign-up or API key needed.<br/>
<a href="https://reuben290.github.io/SkyCast/"><b>Live demo →</b></a><br/>
Plain HTML, CSS and JavaScript. No frameworks, no build step.</p>

![SkyCast showing live weather in Tokyo](docs/screenshot-day.png)

## Features

**Core**
- City search that calls the live [Open-Meteo](https://open-meteo.com) API with `fetch` + `async/await`
- Temperature, conditions, humidity and wind, with a custom icon for each condition
- A loading state while requests are in flight, and clear messages for unknown cities, rate limits and network failures

**Extras**
- **5-day outlook**: daily low/high range bars on one shared scale, so you can compare days at a glance
- **Next 24 hours**: an SVG temperature curve with rain-chance bars, drawn by hand without a chart library
- **°C / °F toggle**: data is cached in metric and converted on screen, so switching units doesn't make another request
- **Use my location**: Geolocation API plus reverse geocoding (BigDataCloud)
- **Theme follows the weather**: page colours shift for clear, cloudy, rain, storm, snow and mist, and switch to a dark palette after local sunset
- **City suggestions** as you type, with arrow-key navigation. Picking one loads by exact coordinates, so Paris, France and Paris, Texas don't get mixed up
- **Instrument-style readouts**: dew point and a comfort label, a wind compass with Beaufort description, a barometer strip, and a sunrise/sunset arc showing how much daylight is left
- **City-local clock**: times show in the searched city's timezone, not yours
- **Shareable links**: the current city is kept in the URL (`?city=Accra,GH`)
- Recent searches, a `/` shortcut to jump to search, auto-refresh when data is more than 10 minutes old, `prefers-reduced-motion` support, and a responsive layout down to phone width

![Night theme: Accra after sunset](docs/screenshot-night.png)

## Running it locally

No API key or install step. Clone the repo and open `index.html` in a browser, or serve the folder with any static server (for example the VS Code Live Server extension).

### Why Open-Meteo?

The first version used OpenWeatherMap, which needs a personal API key. In a front-end-only app that key either has to ship to every visitor's browser or each visitor has to bring their own. Open-Meteo is free for non-commercial use and needs no key, so the live demo works straight away with no secrets anywhere in the code. `js/api.js` turns its WMO weather codes and response format into the simple shape the UI uses, so switching providers only touched that one file.

## Project structure

```
index.html          markup and page skeleton
css/styles.css      design tokens, weather themes, layout
js/api.js           every API request, error handling and data reshaping
js/icons.js         hand-drawn SVG icon set and condition-code mapping
js/app.js           state, rendering, search, chart, forecast, settings
```

## Design notes

The look comes from the logo: cream graph paper, charcoal ink, a mustard sun and slate-blue rain. I wanted it to read like a field notebook or weather-station log rather than a stock dashboard template, so it uses monospace labels, thin rules instead of heavy cards, and line-drawn icons in the same stroke style as the logo.

Fonts: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono).

## Built with

HTML5 · CSS3 (custom properties, grid, `color-mix`) · JavaScript (ES2020+) · [Open-Meteo API](https://open-meteo.com) (weather data CC BY 4.0)
