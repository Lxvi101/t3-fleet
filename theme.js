// Grid follows T3's appearance: dark when T3 is dark, light when it's light.
// The light theme is derived from the dark stylesheet, so every rule has a
// light version without keeping two stylesheets in step:
// - dark surfaces turn light, and raised ones (cards, panels) turn white,
// - light text turns dark,
// - white hairlines and overlays turn into black ones of the same strength,
// - shadows soften,
// - accents keep their hue, and as text they darken a little for contrast.

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export function parseColor(text) {
  const s = String(text).trim().toLowerCase();
  if (s === "white") return { r: 255, g: 255, b: 255, a: 1 };
  if (s === "black") return { r: 0, g: 0, b: 0, a: 1 };
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (p.length < 3 || p.some((v) => !Number.isFinite(v))) return null;
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  return null;
}
function toHsl({ r, g, b }) {
  (r /= 255), (g /= 255), (b /= 255);
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min,
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h / 6, s, l };
}
function fromHsl({ h, s, l }) {
  const f = (n) => {
    const k = (n + h * 12) % 12,
      a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return { r: f(0), g: f(8), b: f(4) };
}
const out = ({ r, g, b }, a) =>
  a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`;

// One color in its light-theme form. `kind` is "fg" for text and
// strokes, "shadow" for shadows, "bg" for surfaces and borders.
export function toLight(text, kind = "bg") {
  const c = parseColor(text);
  if (!c) return text;
  const hsl = toHsl(c);
  const neutral = hsl.s < 0.18 || hsl.l > 0.94 || hsl.l < 0.05;
  // White overlays and hairlines become black ones.
  if (neutral && hsl.l > 0.85 && c.a < 0.6) return out({ r: 0, g: 0, b: 0 }, c.a * 0.85);
  // Shadows soften. Faint dark washes stay dark washes.
  if (neutral && hsl.l < 0.25 && ((kind === "shadow" && c.a < 0.9) || c.a < 0.35) && kind !== "fg")
    return out(c, c.a * 0.45);
  if (neutral) {
    if (kind === "fg") {
      // Dark text sits on bright accents (badges, buttons): keep it.
      if (hsl.l <= 0.5) return text;
      return out(fromHsl({ ...hsl, l: clamp(1 - hsl.l, 0.07, 0.6) }), c.a);
    }
    // Surfaces: the darker, the further back. Raised ones turn white.
    const l = hsl.l < 0.5 ? clamp(0.94 + (hsl.l - 0.06) * 0.6, 0.9, 1) : clamp(1.05 - hsl.l, 0.06, 1);
    return out(fromHsl({ ...hsl, l }), c.a);
  }
  // Accents keep their hue. As text they darken a little to stay readable.
  if (kind === "fg" && hsl.l > 0.52)
    return out(fromHsl({ h: hsl.h, s: clamp(hsl.s * 1.05), l: clamp(hsl.l - 0.2, 0.34, 0.6) }), c.a);
  return text;
}

const colorPattern = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/g;
const fgProps = /^(color|-webkit-text-fill-color|caret-color|text-decoration-color|stroke|--(fg|muted|hot|state|tone|level|news))$/;
const shadowProps = /shadow|^filter$/;
export function lightValue(prop, value) {
  const kind = fgProps.test(prop) ? "fg" : shadowProps.test(prop) ? "shadow" : "bg";
  return String(value).replace(colorPattern, (m) => toLight(m, kind));
}

// Split on top-level commas only: :is(a, b) stays whole.
const parts = (selector) => {
  const out = [];
  let depth = 0,
    start = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (ch === "," && depth === 0) {
      out.push(selector.slice(start, i));
      start = i + 1;
    }
  }
  out.push(selector.slice(start));
  return out;
};
const lightSelector = (selector) =>
  parts(selector)
    .map((s) => s.trim())
    .filter((s) => s.includes("#t3-fleet"))
    .map((s) => s.replace("#t3-fleet", '#t3-fleet:where([data-theme="light"])'))
    .join(",");

// "a: b; c: d(e; f)" into [prop, value, important], respecting brackets and
// quotes.
export function declarations(text) {
  const out = [];
  let depth = 0,
    quote = "",
    start = 0;
  const push = (end) => {
    const part = text.slice(start, end).trim();
    start = end + 1;
    const i = part.indexOf(":");
    if (i < 1) return;
    let value = part.slice(i + 1).trim();
    const important = /!important$/i.test(value);
    if (important) value = value.replace(/\s*!important$/i, "");
    out.push([part.slice(0, i).trim().toLowerCase(), value, important]);
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote && text[i - 1] !== "\\") quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === ";" && depth === 0) push(i);
  }
  push(text.length);
  return out;
}

// The light rules for every #t3-fleet rule in these style rules.
export function lightCss(rules) {
  let css = "";
  for (const rule of rules) {
    if (rule.cssRules && rule.media) {
      const inner = lightCss(rule.cssRules);
      if (inner) css += `@media ${rule.media.mediaText}{${inner}}`;
      continue;
    }
    if (!rule.selectorText || !rule.style) continue;
    const selector = lightSelector(rule.selectorText);
    if (!selector) continue;
    let body = "";
    // Read the declarations as written: shorthands that use var() have no
    // longhand values in the CSSOM.
    for (const [prop, value, important] of declarations(rule.style.cssText)) {
      if (prop === "color-scheme") {
        body += "color-scheme:light;";
        continue;
      }
      const light = lightValue(prop, value);
      if (light !== value) body += `${prop}:${light}${important ? " !important" : ""};`;
    }
    if (body) css += `${selector}{${body}}`;
  }
  return css;
}

// Watches T3's appearance and keeps `el` in step. Calls `onChange` with
// "light" or "dark" whenever it changes.
export function followTheme(el, onChange) {
  const root = document.documentElement;
  let current = null,
    injected = false;
  const sheetRules = () => {
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (rules[0]?.end === ".fleet-chat") rules = rules[0].cssRules;
      if ([...rules].some((r) => r.selectorText?.startsWith("#t3-fleet"))) return rules;
    }
    return null;
  };
  function inject() {
    if (injected) return;
    const rules = sheetRules();
    if (!rules) return;
    const style = document.createElement("style");
    style.dataset.fleetTheme = "light";
    style.textContent = `@scope (:root) to (.fleet-chat) { ${lightCss(rules)} }`;
    document.head.append(style);
    injected = true;
  }
  function apply() {
    const theme = root.classList.contains("dark") ? "dark" : "light";
    if (theme === "light") inject();
    if (theme === current) return;
    current = theme;
    el.dataset.theme = theme;
    onChange?.(theme);
  }
  apply();
  // The stylesheet may still be loading when Grid starts.
  if (current === "light" && !injected) addEventListener("load", apply, { once: true });
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ["class"] });
  return () => current;
}
