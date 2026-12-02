/* ==========================================================================
   app.js — wires the UI to the API and renders the dashboard.
   ========================================================================== */
(function () {
  const { WeatherError } = SkyAPI;
  const { icon, iconKey, skyMood } = SkyIcons;

  const $ = (sel) => document.querySelector(sel);
  const el = {
    form: $("#search-form"),
    input: $("#search-input"),
    status: $("#status"),
    welcome: $("#welcome"),
    report: $("#report"),
    placeMeta: $("#place-meta"),
    placeName: $("#place-name"),
    localTime: $("#local-time"),
    heroIcon: $("#hero-icon"),
    temp: $("#temp"),
    condition: $("#condition"),
    hilo: $("#hilo"),
    gauges: $("#gauges"),
    updated: $("#updated"),
    keyDialog: $("#key-dialog"),
    keyForm: $("#key-form"),
    keyInput: $("#key-input"),
  };

  const state = {
    unit: "metric",
    current: null,
    forecast: null,
    inflight: null,
    clockTimer: null,
  };

  /* ---- Formatting helpers ---------------------------------------------- */
  const toUnit = (c) => (state.unit === "metric" ? c : c * 9 / 5 + 32);
  const deg = (c) => `${Math.round(toUnit(c))}°`;
  const speed = (ms) =>
    state.unit === "metric"
      ? { v: Math.round(ms * 3.6), u: "km/h" }
      : { v: Math.round(ms * 2.237), u: "mph" };

  const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
  const countryName = (code) => {
    try { return regionNames.of(code); } catch { return code; }
  };

  /** A Date shifted into the city's local time — read it with UTC getters. */
  const cityDate = (unixSec, tz) => new Date((unixSec + tz) * 1000);
  const fmtTime = (unixSec, tz) =>
    cityDate(unixSec, tz).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  const fmtDay = (unixSec, tz, style = "long") =>
    cityDate(unixSec, tz).toLocaleDateString("en-GB", { weekday: style, timeZone: "UTC" });
  const fmtDate = (unixSec, tz) =>
    cityDate(unixSec, tz).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const fmtDuration = (sec) => {
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    return h ? `${h}h ${m}m` : `${m}m`;
  };

  const compassPoint = (d) =>
    ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(d / 22.5) % 16];

  const beaufort = (ms) => {
    const scale = [
      [0.5, "Calm"], [1.6, "Light air"], [3.4, "Light breeze"], [5.5, "Gentle breeze"],
      [8, "Moderate breeze"], [10.8, "Fresh breeze"], [13.9, "Strong breeze"],
      [17.2, "Near gale"], [20.8, "Gale"], [24.5, "Strong gale"], [Infinity, "Storm force"],
    ];
    return scale.find(([max]) => ms < max)[1];
  };

  /** Magnus approximation — good to ±0.4 °C in normal ranges. */
  const dewPoint = (t, rh) => {
    const a = 17.62, b = 243.12;
    const g = Math.log(rh / 100) + (a * t) / (b + t);
    return (b * g) / (a - g);
  };

  const escapeHTML = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---- Status line (loading / errors) ---------------------------------- */
  function setStatus(kind, message) {
    if (!kind) {
      el.status.hidden = true;
      el.status.textContent = "";
      delete el.status.dataset.kind;
      return;
    }
    el.status.hidden = false;
    el.status.dataset.kind = kind;
    el.status.textContent = message;
  }

  /* ---- Loading flow ---------------------------------------------------- */
  async function load(label, fetchCurrent) {
    if (!SkyAPI.getKey()) {
      el.keyDialog.showModal();
      return;
    }

    state.inflight?.abort();
    const ctrl = new AbortController();
    state.inflight = ctrl;

    setStatus("loading", `Loading ${label}…`);
    el.report.classList.add("is-stale");

    try {
      const current = await fetchCurrent({ signal: ctrl.signal });
      const forecast = await SkyAPI.forecast(current.coord.lat, current.coord.lon, { signal: ctrl.signal });
      state.current = current;
      state.forecast = forecast;
      setStatus(null);
      render();
    } catch (err) {
      if (err.name === "AbortError") return;
      setStatus("error", explain(err, label));
      if (err.kind === "auth" && !window.SKYCAST_CONFIG) {
        SkyAPI.forgetKey();
        el.keyDialog.showModal();
      }
    } finally {
      if (state.inflight === ctrl) state.inflight = null;
      el.report.classList.remove("is-stale");
    }
  }

  function explain(err, label) {
    if (!(err instanceof WeatherError)) return "Something went wrong reading the weather. Please try again.";
    if (err.kind === "not-found") {
      return `No place called “${label}” turned up. Check the spelling, or add a country code — e.g. “Kumasi, GH”.`;
    }
    return err.message;
  }

  function searchCity(city) {
    city = city.trim();
    if (!city) {
      setStatus("error", "Type a city name first.");
      el.input.focus();
      return;
    }
    load(city, (opts) => SkyAPI.currentByCity(city, opts));
  }

  /* ---- Rendering ------------------------------------------------------- */
  function render() {
    const c = state.current;
    if (!c) return;

    const tz = c.timezone;
    const isNight = c.dt < c.sys.sunrise || c.dt > c.sys.sunset;
    const key = iconKey(c.weather[0].id, isNight);

    document.body.dataset.sky = skyMood(key);
    document.body.dataset.night = String(isNight);

    // Hero
    const country = c.sys.country ? countryName(c.sys.country) : "";
    el.placeName.innerHTML = escapeHTML(c.name) + (country ? `<span>,</span><br>${escapeHTML(country)}` : "");
    document.title = `${Math.round(toUnit(c.main.temp))}° ${c.name} · SkyCast`;
    el.placeMeta.textContent = `${Math.abs(c.coord.lat).toFixed(2)}°${c.coord.lat >= 0 ? "N" : "S"}  ${Math.abs(c.coord.lon).toFixed(2)}°${c.coord.lon >= 0 ? "E" : "W"}`;
    startClock(tz);

    el.heroIcon.innerHTML = icon(key, c.weather[0].description);
    el.temp.innerHTML = `${Math.round(toUnit(c.main.temp))}<sup>°${state.unit === "metric" ? "C" : "F"}</sup>`;
    el.condition.textContent = c.weather[0].description;
    el.hilo.textContent = `H ${deg(c.main.temp_max)}  ·  L ${deg(c.main.temp_min)}  ·  feels ${deg(c.main.feels_like)}`;

    el.gauges.innerHTML = [humidityGauge(c), windGauge(c), airGauge(c), sunGauge(c)].join("");

    el.updated.textContent = `Observed ${fmtTime(c.dt, tz)} local time · refreshed ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;

    el.welcome.hidden = true;
    el.report.hidden = false;
    // restart entrance animation
    el.report.style.animation = "none";
    void el.report.offsetWidth;
    el.report.style.animation = "";
  }

  function startClock(tz) {
    clearInterval(state.clockTimer);
    const tick = () => {
      const now = Math.floor(Date.now() / 1000);
      el.localTime.innerHTML = `<b>${fmtTime(now, tz)}</b> local · ${fmtDate(now, tz)}`;
    };
    tick();
    state.clockTimer = setInterval(tick, 15000);
  }

  function gauge(label, value, viz, note) {
    return `<div class="gauge">
      <p class="eyebrow">${label}</p>
      <p class="gauge__value">${value}</p>
      ${viz ? `<div class="gauge__viz">${viz}</div>` : ""}
      <p class="gauge__note">${note}</p>
    </div>`;
  }

  function humidityGauge(c) {
    const rh = c.main.humidity;
    const on = Math.round(rh / 5);
    const ticks = Array.from({ length: 20 }, (_, i) => `<i class="${i < on ? "on" : ""}"></i>`).join("");
    const dp = dewPoint(c.main.temp, rh);
    const feel = dp >= 21 ? "Oppressive" : dp >= 18 ? "Muggy" : dp >= 13 ? "Comfortable" : dp >= 5 ? "Fresh" : "Dry";
    return gauge("Humidity", `${rh}<small>%</small>`, `<div class="ticks">${ticks}</div>`, `${feel} · dew point ${deg(dp)}`);
  }

  function windGauge(c) {
    const { speed: ms, deg: dir = 0, gust } = c.wind;
    const s = speed(ms);
    // Wind direction is where it blows FROM; the needle points where it's going.
    const compass = `<svg class="compass" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="26"/>
      <text x="32" y="12">N</text><text x="54" y="34.5">E</text><text x="32" y="58">S</text><text x="10" y="34.5">W</text>
      <g class="needle" style="transform: rotate(${dir + 180}deg)">
        <path d="M32 14l4 18h-8z"/><path class="tail" d="M28 32h8l-4 16z"/>
      </g>
    </svg>`;
    const gustText = gust ? ` · gusts ${speed(gust).v}` : "";
    return gauge(
      "Wind",
      `${s.v}<small>${s.u}</small>`,
      `<div class="compass-wrap">${compass}<span>${compassPoint(dir)}<br><small>${dir}°</small></span></div>`,
      `${beaufort(ms)}${gustText}`
    );
  }

  function airGauge(c) {
    const p = c.main.pressure;
    const vis = c.visibility ?? 10000;
    const visText = state.unit === "metric" ? `${(vis / 1000).toFixed(vis < 10000 ? 1 : 0)} km` : `${(vis / 1609).toFixed(1)} mi`;
    const trend = p < 1000 ? "Low — unsettled" : p > 1022 ? "High — settled" : "Normal";
    return gauge(
      "Pressure",
      `${p}<small>hPa</small>`,
      "",
      `${trend}<br>Visibility ${visText}${vis >= 10000 ? "+" : ""} · cloud ${c.clouds?.all ?? 0}%`
    );
  }

  function sunGauge(c) {
    const { sunrise, sunset } = c.sys;
    const tz = c.timezone;
    const now = Math.floor(Date.now() / 1000);
    const dayLen = sunset - sunrise;
    const t = Math.min(1, Math.max(0, (now - sunrise) / dayLen));

    // Half-ellipse from (8,46) to (152,46), peak at y=8
    const a = Math.PI * (1 - t);
    const x = 80 + 72 * Math.cos(a);
    const y = 46 - 38 * Math.sin(a);
    const up = now >= sunrise && now <= sunset;

    const arc = `<svg class="sunarc" viewBox="0 0 160 52" aria-hidden="true">
      <path class="track" d="M8 46A72 38 0 0 1 152 46"/>
      ${t > 0 ? `<path class="done" d="M8 46A72 38 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}"/>` : ""}
      <line class="horizon" x1="0" y1="46" x2="160" y2="46"/>
      ${up ? `<circle class="dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/>` : ""}
    </svg>
    <div class="sun-times"><span>↑ ${fmtTime(sunrise, tz)}</span><span>${fmtTime(sunset, tz)} ↓</span></div>`;

    let note;
    if (now < sunrise) note = `Sunrise in ${fmtDuration(sunrise - now)}`;
    else if (up) note = `${fmtDuration(sunset - now)} of daylight left`;
    else note = `Sun set ${fmtDuration(now - sunset)} ago`;

    return gauge("Daylight", fmtDuration(dayLen), arc, note);
  }

  /* ---- API key dialog -------------------------------------------------- */
  el.keyForm.addEventListener("submit", () => {
    const key = el.keyInput.value.trim();
    if (!key) return;
    SkyAPI.saveKey(key);
    setStatus(null);
    if (el.input.value.trim()) searchCity(el.input.value);
  });

  /* ---- Events ---------------------------------------------------------- */
  el.form.addEventListener("submit", (e) => {
    e.preventDefault();
    searchCity(el.input.value);
  });

  document.querySelectorAll("[data-city]").forEach((btn) =>
    btn.addEventListener("click", () => {
      el.input.value = btn.dataset.city;
      searchCity(btn.dataset.city);
    })
  );

  // Expose a few internals for the feature modules below.
  window.SkyApp = { state, el, render, load, searchCity, setStatus, fmtDay, fmtTime, cityDate, deg, toUnit, escapeHTML };
})();
