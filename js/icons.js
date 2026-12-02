/* ==========================================================================
   icons.js — hand-drawn line icons in the same style as the SkyCast logo.
   All icons share a 64×64 viewBox and are coloured through CSS classes
   (.ink / .sun / .rain), so they follow the current weather theme.
   ========================================================================== */
(function () {
  const W = 3; // stroke width in viewBox units

  const cloud = (cls = "ink") =>
    `<path class="${cls} cloud" stroke-width="${W}" d="M18 46h28a10 10 0 0 0 1-19.95A14 14 0 0 0 20.5 24 11 11 0 0 0 18 46z"/>`;

  const rays = (cx, cy, inner, outer, count = 8) => {
    let d = "";
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x1 = cx + Math.cos(a) * inner, y1 = cy + Math.sin(a) * inner;
      const x2 = cx + Math.cos(a) * outer, y2 = cy + Math.sin(a) * outer;
      d += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    return d;
  };

  const sun = (cx, cy, r) => `
    <g class="rays" style="transform-origin:${cx}px ${cy}px"><path class="sun" stroke-width="${W}" d="${rays(cx, cy, r + 5, r + 10)}"/></g>
    <circle class="sun" stroke-width="${W}" cx="${cx}" cy="${cy}" r="${r}"/>`;

  const moon = (cx, cy, s = 1) =>
    `<path class="ink" stroke-width="${W}" transform="translate(${cx} ${cy}) scale(${s})" d="M6 -12a13 13 0 1 0 8 19 10.5 10.5 0 0 1 -8 -19z"/>`;

  const star = (x, y) => `<path class="sun" stroke-width="2" d="M${x} ${y - 3}v6M${x - 3} ${y}h6"/>`;

  const drops = (short = false) => {
    const len = short ? 2 : 6;
    return `<g class="drops"><path class="rain" stroke-width="${W}" d="M24 52l-2 ${len}M33 52l-2 ${len}M42 52l-2 ${len}"/></g>`;
  };

  const flakes = () => {
    const f = (x, y) => `M${x} ${y - 3.5}v7M${x - 3} ${y - 1.8}l6 3.6M${x - 3} ${y + 1.8}l6 -3.6`;
    return `<g class="drops"><path class="rain" stroke-width="2.2" d="${f(24, 55)}${f(40, 55)}"/></g>`;
  };

  const ICONS = {
    "clear-day": sun(32, 32, 11),
    "clear-night": moon(30, 32, 1.35) + star(48, 16) + star(52, 30),
    "partly-day": sun(22, 20, 8) + `<g class="drift" transform="translate(6 4)">${cloud()}</g>`,
    "partly-night": moon(24, 22, 0.9) + `<g class="drift" transform="translate(6 4)">${cloud()}</g>`,
    clouds:
      `<g transform="translate(9 -7) scale(.8)" opacity=".45">${cloud()}</g>` +
      `<g class="drift">${cloud()}</g>`,
    drizzle: cloud() + drops(true),
    rain: cloud() + drops(),
    storm: cloud() + `<path class="bolt" stroke-width="2.4" d="M34 44l-7 10h7l-4 8 10-12h-7l4-6z"/>`,
    snow: cloud() + flakes(),
    mist: `<path class="ink" stroke-width="${W}" d="M10 24h30a5 5 0 1 0 -5 -5M14 34h38M8 44h26a5 5 0 1 1 -5 5"/>`,
  };

  /** Map a condition id (OpenWeatherMap-style, see api.js) to one of our icon keys. */
  function iconKey(id, isNight) {
    if (id >= 200 && id < 300) return "storm";
    if (id >= 300 && id < 400) return "drizzle";
    if (id === 511) return "snow"; // freezing rain
    if (id >= 500 && id < 600) return "rain";
    if (id >= 600 && id < 700) return "snow";
    if (id >= 700 && id < 800) return "mist";
    if (id === 800) return isNight ? "clear-night" : "clear-day";
    if (id === 801 || id === 802) return isNight ? "partly-night" : "partly-day";
    return "clouds";
  }

  /** Map an icon key to a page mood (body[data-sky]). */
  function skyMood(key) {
    if (key.startsWith("clear") || key.startsWith("partly")) return "clear";
    if (key === "drizzle") return "rain";
    return key; // clouds | rain | storm | snow | mist
  }

  function icon(key, label = "") {
    const a11y = label ? `role="img" aria-label="${label}"` : `aria-hidden="true"`;
    return `<svg class="wx" viewBox="0 0 64 64" ${a11y}>${ICONS[key] || ICONS.clouds}</svg>`;
  }

  /** Same icon as a <g>, for drawing inside another SVG (e.g. the chart). */
  function iconGroup(key, x, y, size) {
    return `<g class="wx" transform="translate(${x} ${y}) scale(${size / 64})">${ICONS[key] || ICONS.clouds}</g>`;
  }

  window.SkyIcons = { icon, iconGroup, iconKey, skyMood };
})();
