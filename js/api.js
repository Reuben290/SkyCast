/* ==========================================================================
   api.js — all weather and place lookups. No API key needed.
     · Weather + forecast: Open-Meteo        https://open-meteo.com
     · City search:        Open-Meteo Geocoding
     · "Use my location":  BigDataCloud reverse geocoding (client endpoint)
   Responses are reshaped into one simple format the UI understands.
   Data is always requested in metric; the UI converts for °F.
   ========================================================================== */
(function () {
  class WeatherError extends Error {
    constructor(kind, message) {
      super(message);
      this.kind = kind; // "not-found" | "rate" | "network" | "unknown"
    }
  }

  async function getJSON(url, { signal } = {}) {
    let res;
    try {
      res = await fetch(url, { signal });
    } catch (err) {
      if (err.name === "AbortError") throw err;
      throw new WeatherError("network", "Couldn’t reach the weather service. Check your connection and try again.");
    }
    if (res.ok) return res.json();
    if (res.status === 429) throw new WeatherError("rate", "Too many requests right now. Give it a minute and try again.");
    throw new WeatherError("unknown", `The weather service replied with an error (${res.status}).`);
  }

  const qs = (params) => new URLSearchParams(params).toString();

  /* ---- WMO weather codes → condition id + description ------------------
     The icon set keys off OpenWeatherMap-style ids (2xx storm, 5xx rain…),
     so Open-Meteo's WMO codes are translated into that scheme. */
  const WMO = {
    0: [800, "clear sky"], 1: [801, "mainly clear"], 2: [802, "partly cloudy"], 3: [804, "overcast"],
    45: [741, "fog"], 48: [741, "freezing fog"],
    51: [300, "light drizzle"], 53: [301, "drizzle"], 55: [302, "heavy drizzle"],
    56: [511, "freezing drizzle"], 57: [511, "freezing drizzle"],
    61: [500, "light rain"], 63: [501, "rain"], 65: [502, "heavy rain"],
    66: [511, "freezing rain"], 67: [511, "freezing rain"],
    71: [600, "light snow"], 73: [601, "snow"], 75: [602, "heavy snow"], 77: [600, "snow grains"],
    80: [520, "rain showers"], 81: [521, "rain showers"], 82: [522, "violent rain showers"],
    85: [620, "snow showers"], 86: [621, "heavy snow showers"],
    95: [211, "thunderstorm"], 96: [211, "thunderstorm with hail"], 99: [211, "thunderstorm with hail"],
  };
  const condition = (code) => {
    const [id, description] = WMO[code] || [804, "cloudy"];
    return { id, description };
  };

  /* ---- Places ----------------------------------------------------------- */
  const toPlace = (r) => ({ name: r.name, state: r.admin1, country: r.country_code, lat: r.latitude, lon: r.longitude });

  /** City suggestions for the search box. */
  async function searchPlaces(query, opts) {
    const data = await getJSON(
      `https://geocoding-api.open-meteo.com/v1/search?${qs({ name: query, count: 6, language: "en" })}`, opts);
    return (data.results || []).map(toPlace);
  }

  /** Turn coordinates into a place name (used for "use my location"). */
  async function placeFromCoords(lat, lon, opts) {
    const d = await getJSON(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?${qs({ latitude: lat, longitude: lon, localityLanguage: "en" })}`, opts);
    const name = d.city || d.locality;
    return name ? { name, country: d.countryCode } : null;
  }

  /* ---- Weather ----------------------------------------------------------
     One Open-Meteo request returns current, hourly and daily data. It's
     cached so forecast() right after a current-weather call is free. */
  const cache = new Map();

  async function fetchWeather(lat, lon, opts) {
    const params = {
      latitude: lat,
      longitude: lon,
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility",
      hourly: "temperature_2m,precipitation_probability,weather_code,is_day",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max",
      timezone: "auto",
      timeformat: "unixtime",
      wind_speed_unit: "ms",
      forecast_days: 6,
    };
    const d = await getJSON(`https://api.open-meteo.com/v1/forecast?${qs(params)}`, opts);
    const c = d.current, h = d.hourly, day = d.daily;

    const current = {
      coord: { lat, lon },
      weather: [condition(c.weather_code)],
      main: {
        temp: c.temperature_2m,
        feels_like: c.apparent_temperature,
        temp_min: day.temperature_2m_min[0],
        temp_max: day.temperature_2m_max[0],
        pressure: Math.round(c.pressure_msl),
        humidity: c.relative_humidity_2m,
      },
      visibility: c.visibility,
      wind: { speed: c.wind_speed_10m, deg: c.wind_direction_10m, gust: c.wind_gusts_10m },
      clouds: { all: c.cloud_cover },
      dt: c.time,
      sys: { sunrise: day.sunrise[0], sunset: day.sunset[0], country: "" },
      timezone: d.utc_offset_seconds,
      name: "",
    };

    // 3-hour steps starting from the current hour, for the 24h chart
    const start = Math.max(0, h.time.findIndex((t) => t > c.time) - 1);
    const list = [];
    for (let i = start; i < h.time.length; i += 3) {
      list.push({
        dt: h.time[i],
        main: { temp: h.temperature_2m[i] },
        weather: [condition(h.weather_code[i])],
        pop: (h.precipitation_probability[i] ?? 0) / 100,
        sys: { pod: h.is_day[i] ? "d" : "n" },
      });
    }

    const daily = day.time.slice(0, 5).map((t, i) => {
      const { id, description } = condition(day.weather_code[i]);
      return {
        dt: t,
        lo: day.temperature_2m_min[i],
        hi: day.temperature_2m_max[i],
        pop: (day.precipitation_probability_max[i] ?? 0) / 100,
        id,
        desc: description,
      };
    });

    cache.set(`${lat},${lon}`, { list, daily, city: { timezone: d.utc_offset_seconds } });
    return current;
  }

  /** Search by text, e.g. "Accra" or "Paris, FR". */
  async function currentByCity(text, opts) {
    const [name, cc] = text.split(",").map((s) => s.trim());
    const places = await searchPlaces(name, opts);
    const place = (cc && places.find((p) => p.country?.toLowerCase() === cc.toLowerCase())) || places[0];
    if (!place) throw new WeatherError("not-found", "We couldn’t find that place.");
    return currentByCoords(place.lat, place.lon, opts, place);
  }

  async function currentByCoords(lat, lon, opts, place = null) {
    const current = await fetchWeather(lat, lon, opts);
    if (place) {
      current.name = place.name;
      current.sys.country = place.country || "";
    }
    return current;
  }

  /** Hourly (3-hour steps) and daily forecast for the last place fetched. */
  async function forecast(lat, lon, opts) {
    const key = `${lat},${lon}`;
    if (!cache.has(key)) await fetchWeather(lat, lon, opts);
    return cache.get(key);
  }

  window.SkyAPI = { WeatherError, searchPlaces, placeFromCoords, currentByCity, currentByCoords, forecast };
})();
