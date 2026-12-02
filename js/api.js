/* ==========================================================================
   api.js — every call to OpenWeatherMap goes through here.
   Data is always requested in metric; the UI converts for °F, so toggling
   units never costs another request.
   ========================================================================== */
(function () {
  const BASE = "https://api.openweathermap.org";
  const KEY_STORAGE = "skycast:key";

  class WeatherError extends Error {
    constructor(kind, message) {
      super(message);
      this.kind = kind; // "not-found" | "auth" | "rate" | "network" | "unknown"
    }
  }

  function getKey() {
    const fromConfig = window.SKYCAST_CONFIG && window.SKYCAST_CONFIG.OWM_API_KEY;
    if (fromConfig && !fromConfig.startsWith("paste-")) return fromConfig;
    return localStorage.getItem(KEY_STORAGE) || "";
  }

  function saveKey(key) {
    localStorage.setItem(KEY_STORAGE, key.trim());
  }

  function forgetKey() {
    localStorage.removeItem(KEY_STORAGE);
  }

  async function request(path, params, { signal } = {}) {
    const url = new URL(path, BASE);
    Object.entries({ ...params, appid: getKey() }).forEach(([k, v]) => url.searchParams.set(k, v));

    let res;
    try {
      res = await fetch(url, { signal });
    } catch (err) {
      if (err.name === "AbortError") throw err;
      throw new WeatherError("network", "Couldn’t reach the weather service. Check your connection and try again.");
    }

    if (res.ok) return res.json();

    switch (res.status) {
      case 404:
        throw new WeatherError("not-found", "We couldn’t find that place.");
      case 401:
        throw new WeatherError("auth", "The API key was rejected. New keys can take up to an hour to activate.");
      case 429:
        throw new WeatherError("rate", "Too many requests right now. Give it a minute and try again.");
      default:
        throw new WeatherError("unknown", `The weather service replied with an error (${res.status}).`);
    }
  }

  /** City suggestions for the search box. */
  function searchPlaces(query, opts) {
    return request("/geo/1.0/direct", { q: query, limit: 5 }, opts);
  }

  /** Turn coordinates into a place name (used for "use my location"). */
  async function placeFromCoords(lat, lon, opts) {
    const [place] = await request("/geo/1.0/reverse", { lat, lon, limit: 1 }, opts);
    return place || null;
  }

  function currentByCity(city, opts) {
    return request("/data/2.5/weather", { q: city, units: "metric" }, opts);
  }

  function currentByCoords(lat, lon, opts) {
    return request("/data/2.5/weather", { lat, lon, units: "metric" }, opts);
  }

  /** 5 days in 3-hour steps (40 entries). */
  function forecast(lat, lon, opts) {
    return request("/data/2.5/forecast", { lat, lon, units: "metric" }, opts);
  }

  window.SkyAPI = {
    WeatherError,
    getKey,
    saveKey,
    forgetKey,
    searchPlaces,
    placeFromCoords,
    currentByCity,
    currentByCoords,
    forecast,
  };
})();
