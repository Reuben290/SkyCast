/* ==========================================================================
   app.js — wires the UI to the API and renders the dashboard.
   ========================================================================== */
(function () {
  const { WeatherError } = SkyAPI;
  const { icon, iconGroup, iconKey, skyMood } = SkyIcons;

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
    chart: $("#hourly-chart"),
    chartSub: $("#chart-sub"),
    forecastList: $("#forecast"),
    keyDialog: $("#key-dialog"),
    keyForm: $("#key-form"),
    keyInput: $("#key-input"),
  };

  const state = {
    unit: "metric",
    current: null,
    forecast: null,
    inflight: null,
    loadedAt: 0,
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
    const mins = Math.round(sec / 60);
    const h = Math.floor(mins / 60), m = mins % 60;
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
  /**
   * @param label        what the user asked for (used in messages)
   * @param fetchCurrent fn(opts) → current-weather JSON
   * @param displayName  optional name to show instead of OWM's station name
   */
  async function load(label, fetchCurrent, displayName = null) {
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
      if (displayName) current.name = displayName;
      state.current = current;
      state.forecast = forecast;
      state.loadedAt = Date.now();
      setStatus(null);
      render();
      remember(current);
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
    renderHourly();
    renderDaily();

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
    // Barometer strip: 970–1050 hPa, marker at the current reading
    const pos = Math.min(100, Math.max(0, ((p - 970) / 80) * 100));
    const baro = `<div class="baro"><i style="left:${pos}%"></i></div>
      <div class="baro__scale"><span>Low</span><span>1013</span><span>High</span></div>`;
    return gauge(
      "Pressure",
      `${p}<small>hPa</small>`,
      baro,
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

  /* ---- Next 24 hours (SVG line chart) ---------------------------------- */
  function renderHourly() {
    const tz = state.forecast.city.timezone;
    const pts = state.forecast.list.slice(0, 9); // 9 × 3h = 24h span
    const W = 640, H = 210, padX = 28, top = 34, bottom = 150;

    const temps = pts.map((p) => toUnit(p.main.temp));
    const lo = Math.min(...temps), hi = Math.max(...temps);
    const span = Math.max(hi - lo, 4); // keep flat days from looking dramatic
    const mid = (hi + lo) / 2;
    const xAt = (i) => padX + (i * (W - padX * 2)) / (pts.length - 1);
    const yAt = (t) => (top + bottom) / 2 - ((t - mid) / span) * (bottom - top);

    // Smooth curve through the points (Catmull-Rom → cubic Bézier)
    const xy = temps.map((t, i) => [xAt(i), yAt(t)]);
    let line = `M${xy[0][0]} ${xy[0][1]}`;
    for (let i = 0; i < xy.length - 1; i++) {
      const p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      line += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    const area = `${line}L${xy.at(-1)[0]} ${bottom + 12}L${xy[0][0]} ${bottom + 12}Z`;

    const nodes = pts.map((p, i) => {
      const [x, y] = xy[i];
      const pop = Math.round((p.pop || 0) * 100);
      const popH = (pop / 100) * 22;
      return `
        <line class="gridline" x1="${x}" y1="${top - 10}" x2="${x}" y2="${bottom + 12}"/>
        ${pop ? `<rect class="pop" x="${x - 5}" y="${bottom + 12 - popH}" width="10" height="${popH}" rx="2"><title>${pop}% chance of rain</title></rect>` : ""}
        <circle class="pt ${i === 0 ? "now" : ""}" cx="${x}" cy="${y}" r="${i === 0 ? 5 : 3.5}"/>
        <text class="lbl" x="${x}" y="${y - 12}">${Math.round(temps[i])}°</text>
        <text class="hr" x="${x}" y="${bottom + 32}">${i === 0 ? "Now" : fmtTime(p.dt, tz)}</text>
        ${iconGroup(iconKey(p.weather[0].id, p.sys.pod === "n"), x - 12, bottom + 40, 24)}`;
    }).join("");

    el.chart.innerHTML = `<svg viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Temperature for the next 24 hours, from ${Math.round(lo)}° to ${Math.round(hi)}°">
      <defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" style="stop-color:var(--accent);stop-opacity:.35"/>
        <stop offset="1" style="stop-color:var(--accent);stop-opacity:0"/>
      </linearGradient></defs>
      <path class="area" d="${area}"/>
      <path class="line draw" d="${line}"/>
      ${nodes}
    </svg>`;

    const wettest = pts.reduce((a, b) => ((b.pop || 0) > (a.pop || 0) ? b : a));
    el.chartSub.textContent =
      (wettest.pop || 0) >= 0.2
        ? `rain chance peaks ${Math.round(wettest.pop * 100)}% at ${fmtTime(wettest.dt, tz)}`
        : "looks dry for the next 24h";
  }

  /* ---- 5-day outlook ---------------------------------------------------- */
  function summariseDays() {
    const tz = state.forecast.city.timezone;
    const days = new Map();
    for (const p of state.forecast.list) {
      const d = cityDate(p.dt, tz);
      const key = d.toISOString().slice(0, 10);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push({ p, hour: d.getUTCHours() });
    }
    return [...days.values()].slice(0, 5).map((entries) => {
      // Use the reading nearest midday as the day's "headline" weather
      const noon = entries.reduce((a, b) => (Math.abs(b.hour - 13) < Math.abs(a.hour - 13) ? b : a)).p;
      return {
        dt: entries[0].p.dt,
        lo: Math.min(...entries.map((e) => e.p.main.temp_min)),
        hi: Math.max(...entries.map((e) => e.p.main.temp_max)),
        pop: Math.max(...entries.map((e) => e.p.pop || 0)),
        id: noon.weather[0].id,
        desc: noon.weather[0].description,
      };
    });
  }

  function renderDaily() {
    const tz = state.forecast.city.timezone;
    const days = summariseDays();
    const min = Math.min(...days.map((d) => d.lo));
    const max = Math.max(...days.map((d) => d.hi));
    const pct = (t) => ((t - min) / Math.max(max - min, 1)) * 100;

    el.forecastList.innerHTML = days.map((d, i) => `
      <li>
        <span class="day">${i === 0 ? "Today" : fmtDay(d.dt, tz, "short")}</span>
        <span class="ico">${icon(iconKey(d.id, false), d.desc)}</span>
        <span class="lo">${deg(d.lo)}</span>
        <span class="range" title="${escapeHTML(d.desc)}"><i style="left:${pct(d.lo)}%;right:${100 - pct(d.hi)}%"></i></span>
        <span class="hi">${deg(d.hi)}</span>
        ${d.pop >= 0.3 ? `<span class="wet">${Math.round(d.pop * 100)}% chance of rain · ${escapeHTML(d.desc)}</span>` : ""}
      </li>`).join("");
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
    clearTimeout(suggest.timer);
    closeSuggestions();
    searchCity(el.input.value);
  });

  document.querySelectorAll("[data-city]").forEach((btn) =>
    btn.addEventListener("click", () => {
      el.input.value = btn.dataset.city;
      searchCity(btn.dataset.city);
    })
  );

  /* ---- City suggestions (geocoding autocomplete) ----------------------- */
  const suggest = { items: [], active: -1, timer: null, ctrl: null };
  const list = $("#suggestions");

  function placeLabel(p) {
    return [p.state, countryName(p.country)].filter(Boolean).join(", ");
  }

  function loadPlace(p) {
    closeSuggestions();
    el.input.value = p.name;
    load(p.name, (opts) => SkyAPI.currentByCoords(p.lat, p.lon, opts), p.name);
  }

  function closeSuggestions() {
    list.hidden = true;
    list.innerHTML = "";
    suggest.items = [];
    suggest.active = -1;
    el.input.setAttribute("aria-expanded", "false");
    el.input.removeAttribute("aria-activedescendant");
  }

  function showSuggestions(places) {
    // The geocoder often returns the same city twice (different local names)
    const seen = new Set();
    suggest.items = places.filter((p) => {
      const k = `${p.name}|${p.state}|${p.country}`;
      return !seen.has(k) && seen.add(k);
    });
    suggest.active = -1;
    if (!suggest.items.length) return closeSuggestions();

    list.innerHTML = suggest.items
      .map((p, i) => `<li role="option" id="sug-${i}" data-i="${i}" aria-selected="false">
          <span>${escapeHTML(p.name)}</span><small>${escapeHTML(placeLabel(p))}</small></li>`)
      .join("");
    list.hidden = false;
    el.input.setAttribute("aria-expanded", "true");
  }

  function highlight(i) {
    const n = suggest.items.length;
    suggest.active = (i + n) % n;
    [...list.children].forEach((li, idx) => li.setAttribute("aria-selected", String(idx === suggest.active)));
    el.input.setAttribute("aria-activedescendant", `sug-${suggest.active}`);
  }

  el.input.addEventListener("input", () => {
    clearTimeout(suggest.timer);
    const q = el.input.value.trim();
    if (q.length < 2 || !SkyAPI.getKey()) return closeSuggestions();

    suggest.timer = setTimeout(async () => {
      suggest.ctrl?.abort();
      suggest.ctrl = new AbortController();
      try {
        showSuggestions(await SkyAPI.searchPlaces(q, { signal: suggest.ctrl.signal }));
      } catch {
        closeSuggestions(); // suggestions are a nice-to-have; stay quiet on failure
      }
    }, 280);
  });

  el.input.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); highlight(suggest.active + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); highlight(suggest.active - 1); }
    else if (e.key === "Escape") closeSuggestions();
    else if (e.key === "Enter" && suggest.active >= 0) {
      e.preventDefault();
      loadPlace(suggest.items[suggest.active]);
    }
  });

  // mousedown fires before the input's blur, so the click isn't lost
  list.addEventListener("mousedown", (e) => {
    const li = e.target.closest("li");
    if (!li) return;
    e.preventDefault();
    loadPlace(suggest.items[+li.dataset.i]);
  });

  el.input.addEventListener("blur", () => setTimeout(closeSuggestions, 100));

  // Press "/" anywhere to jump to search
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== el.input && !e.target.closest("input, textarea, dialog")) {
      e.preventDefault();
      el.input.focus();
      el.input.select();
    }
  });

  /* ---- Use my location ------------------------------------------------- */
  const locateBtn = $("#locate-btn");

  locateBtn.addEventListener("click", () => {
    if (!("geolocation" in navigator)) {
      setStatus("error", "Your browser doesn’t support location lookup — search for a city instead.");
      return;
    }
    locateBtn.classList.add("is-busy");
    setStatus("loading", "Finding you…");

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        locateBtn.classList.remove("is-busy");
        const { latitude: lat, longitude: lon } = coords;
        let name = null;
        try {
          const place = await SkyAPI.placeFromCoords(lat, lon);
          name = place?.name || null;
        } catch { /* fall back to OWM's station name */ }
        load("your location", (opts) => SkyAPI.currentByCoords(lat, lon, opts), name);
      },
      (err) => {
        locateBtn.classList.remove("is-busy");
        setStatus(
          "error",
          err.code === err.PERMISSION_DENIED
            ? "Location access was blocked. Allow it in your browser settings, or just search for a city."
            : "Couldn’t get your location right now. Try searching for a city instead."
        );
      },
      { timeout: 10000, maximumAge: 10 * 60 * 1000 }
    );
  });

  /* ---- Recent searches + shareable URL --------------------------------- */
  const RECENT_KEY = "skycast:recent";
  const recentBox = $("#recent");
  const recentList = $("#recent-list");

  function remember(c) {
    const entry = { name: c.name, country: c.sys.country, lat: c.coord.lat, lon: c.coord.lon };
    const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]")
      .filter((r) => !(r.name === entry.name && r.country === entry.country));
    recent.unshift(entry);
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, 6)));
    renderRecent();

    // Put the city in the URL so a reading can be shared or bookmarked
    const url = new URL(location.href);
    url.searchParams.set("city", c.sys.country ? `${c.name},${c.sys.country}` : c.name);
    history.replaceState(null, "", url);
  }

  function renderRecent() {
    const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    recentBox.hidden = !recent.length;
    recentList.innerHTML = recent
      .map((r, i) => `<button type="button" class="chip" data-recent="${i}">${escapeHTML(r.name)}<small> ${escapeHTML(r.country || "")}</small></button>`)
      .join("");
  }

  recentList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-recent]");
    if (!btn) return;
    const r = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]")[+btn.dataset.recent];
    if (r) loadPlace(r);
  });

  /* ---- °C / °F --------------------------------------------------------- */
  const unitButtons = document.querySelectorAll("[data-unit]");

  function setUnit(unit) {
    state.unit = unit;
    localStorage.setItem("skycast:unit", unit);
    unitButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === unit)));
    render(); // data is cached in metric, so this is instant
  }

  unitButtons.forEach((b) => b.addEventListener("click", () => setUnit(b.dataset.unit)));

  /* ---- Keep the reading fresh ------------------------------------------ */
  // OWM updates roughly every 10 minutes; refresh quietly when the tab is
  // visible and the data has gone stale.
  const STALE_MS = 10 * 60 * 1000;

  function refreshIfStale() {
    const c = state.current;
    if (!c || document.hidden || state.inflight || Date.now() - state.loadedAt < STALE_MS) return;
    const { lat, lon } = c.coord;
    load(c.name, (opts) => SkyAPI.currentByCoords(lat, lon, opts), c.name);
  }
  setInterval(refreshIfStale, 60 * 1000);
  document.addEventListener("visibilitychange", refreshIfStale);

  /* ---- Start-up -------------------------------------------------------- */
  const savedUnit = localStorage.getItem("skycast:unit");
  if (savedUnit === "imperial" || savedUnit === "metric") setUnit(savedUnit);
  renderRecent();

  const sharedCity = new URLSearchParams(location.search).get("city");
  if (sharedCity) {
    el.input.value = sharedCity.split(",")[0];
    searchCity(sharedCity);
  }
})();
