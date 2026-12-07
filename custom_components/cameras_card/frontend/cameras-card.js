/*
 * Cameras card for Home Assistant.
 * Up to four cameras in a grid, live or as refreshing snapshots, with detection badges
 * (motion / person / vehicle / animal / visitor). A click opens the camera in a
 * full-window view, optionally from a different (full-resolution) camera entity.
 *
 *   type: custom:cameras-card
 *   title: Cameras            # optional
 *   scale: 1.1                # optional size factor (default 1.1)
 *   details: true             # optional, false hides the header and the status rows
 *   language: en              # optional: en or pl (default: Home Assistant's language)
 *   live: true                # optional, false shows snapshots refreshed every ~10 s instead of live video
 *   columns: 2                # optional, default: as many as fit (up to 4)
 *   aspect_ratio: "16:9"      # optional
 *   cameras:                  # one to four
 *     - entity: camera.driveway_sub       # shown in the grid (a low-resolution stream is best)
 *       full: camera.driveway_main        # optional, opened on click (default: entity)
 *       name: Driveway                    # optional
 *       motion: binary_sensor.driveway_motion     # optional detection sensors
 *       person: binary_sensor.driveway_person
 *       vehicle: binary_sensor.driveway_vehicle
 *       animal: binary_sensor.driveway_animal
 *       visitor: binary_sensor.doorbell_visitor
 *
 * Part of ha-cameras-card, GPL-3.0.
 */
const MAX_CAMERAS = 4;
const BAD_STATES = new Set(["unavailable", "unknown"]);
const DETECTIONS = [
  // key, icon; order = priority for the tile colour and the header chip
  ["visitor", "mdi:doorbell"],
  ["person", "mdi:walk"],
  ["vehicle", "mdi:car"],
  ["animal", "mdi:paw"],
  ["motion", "mdi:motion-sensor"],
];
const COLORS = {
  live: "var(--success-color, #43a047)",
  idle: "var(--disabled-text-color, #9e9e9e)",
  alert: "var(--error-color, #db4437)",
  info: "var(--info-color, #039be5)",
};

const I18N = {
  en: {
    title: "Cameras", live: "live", snapshot: "snapshot", unavailable: "unavailable", online: "online",
    visitor: "visitor", person: "person", vehicle: "vehicle", animal: "animal", motion: "motion",
    last: "motion", calm: "No detections", close: "Close", fullscreen: "Full screen", prev: "Previous camera", next: "Next camera",
    missing: "No cameras configured. Add a <code>cameras:</code> list to the card.",
  },
  pl: {
    title: "Kamery", live: "na żywo", snapshot: "zdjęcie", unavailable: "niedostępna", online: "dostępne",
    visitor: "gość", person: "osoba", vehicle: "pojazd", animal: "zwierzę", motion: "ruch",
    last: "ruch", calm: "Brak wykryć", close: "Zamknij", fullscreen: "Pełny ekran", prev: "Poprzednia kamera", next: "Następna kamera",
    missing: "Nie skonfigurowano kamer. Dodaj listę <code>cameras:</code> w karcie.",
  },
};

const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const hhmm = (t) => {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

// `min_width` / `max_width` card options: a number of pixels or any CSS length (e.g. "60%").
function applyWidths(card, min, max) {
  const css = (value) => (value === undefined || value === null || value === "" ? "" : /^[0-9.]+$/.test(String(value)) ? `${value}px` : String(value));
  for (const [name, attr, value] of [["--minw", "data-minw", css(min)], ["--maxw", "data-maxw", css(max)]]) {
    if (value) {
      card.style.setProperty(name, value);
      card.setAttribute(attr, "");
    } else {
      card.style.removeProperty(name);
      card.removeAttribute(attr);
    }
  }
}

// Home Assistant loads its camera elements (hui-image, ha-camera-stream) on demand;
// creating a picture-entity card through the card helpers makes it load them.
let cameraElements;
function loadCameraElements() {
  if (!cameraElements) {
    cameraElements = (async () => {
      if (!customElements.get("hui-image") && window.loadCardHelpers) {
        const helpers = await window.loadCardHelpers();
        helpers.createCardElement({ type: "picture-entity", entity: "camera.none", camera_image: "camera.none" });
      }
      await customElements.whenDefined("hui-image");
    })();
  }
  return cameraElements;
}

const STYLE = `
  :host { display: block; }
  ha-card { font-size: calc(100% * var(--k)); padding: calc(16px * var(--k)); }
  :host([data-minw]) ha-card { overflow-x: auto; }
  :host([data-maxw]) ha-card { box-sizing: border-box; max-width: var(--maxw); margin-left: auto; margin-right: auto; }
  .inner { min-width: var(--minw, 0); }
  .head { display: flex; align-items: center; gap: calc(8px * var(--k)); flex-wrap: wrap; margin-bottom: calc(10px * var(--k)); }
  .title { font-size: 1.25em; font-weight: 500; flex: 1 1 auto; min-width: 0; }
  .chip { display: inline-flex; align-items: center; gap: calc(4px * var(--k)); padding: 2px calc(10px * var(--k));
          border-radius: 999px; font-size: 0.85em; line-height: 1.8; white-space: nowrap;
          background: var(--secondary-background-color); color: var(--primary-text-color); }
  .chip ha-icon { --mdc-icon-size: calc(16px * var(--k)); }
  .chip.alarm { color: #fff; font-weight: 500; background: ${COLORS.alert}; }

  .grid { display: grid; gap: calc(10px * var(--k)); grid-template-columns: var(--cols, repeat(2, minmax(0, 1fr))); }
  .cam { border: 1px solid var(--divider-color); border-left: calc(4px * var(--k)) solid var(--c, ${COLORS.idle});
         border-radius: calc(8px * var(--k)); overflow: hidden; cursor: pointer; min-width: 0;
         transition: border-color 0.4s; background: var(--card-background-color, var(--ha-card-background, #fff)); }
  .frame { position: relative; aspect-ratio: var(--ar, 16 / 9); background: #000; overflow: hidden; }
  .frame hui-image { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }
  .offline { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
             gap: calc(4px * var(--k)); color: #9e9e9e; font-size: 0.85em; background: #1a1a1a; }
  .offline ha-icon { --mdc-icon-size: calc(34px * var(--k)); }
  .offline[hidden] { display: none; }
  .badges { position: absolute; top: calc(6px * var(--k)); left: calc(6px * var(--k)); display: flex; gap: calc(4px * var(--k)); }
  .badge { display: inline-flex; align-items: center; gap: calc(3px * var(--k)); padding: 1px calc(7px * var(--k));
           border-radius: 999px; background: ${COLORS.alert}; color: #fff; font-size: 0.75em; font-weight: 500; line-height: 1.7; }
  .badge ha-icon { --mdc-icon-size: calc(14px * var(--k)); }
  .zoom { position: absolute; top: calc(6px * var(--k)); right: calc(6px * var(--k)); width: calc(28px * var(--k)); height: calc(28px * var(--k));
          border-radius: 50%; background: rgba(0, 0, 0, 0.45); color: #fff; display: flex; align-items: center; justify-content: center;
          opacity: 0.75; transition: opacity 0.2s; }
  .zoom ha-icon { --mdc-icon-size: calc(18px * var(--k)); }
  .cam:hover .zoom { opacity: 1; }
  .label { position: absolute; left: 0; right: 0; bottom: 0; padding: calc(14px * var(--k)) calc(8px * var(--k)) calc(4px * var(--k));
           color: #fff; font-size: 0.85em; font-weight: 500; background: linear-gradient(transparent, rgba(0, 0, 0, 0.6));
           white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
  .label[hidden] { display: none; }
  .info { display: flex; align-items: center; gap: calc(8px * var(--k)); padding: calc(6px * var(--k)) calc(10px * var(--k));
          font-size: 0.88em; min-width: 0; }
  .info[hidden] { display: none; }
  .dot { width: calc(8px * var(--k)); height: calc(8px * var(--k)); border-radius: 50%; background: var(--c, ${COLORS.idle}); flex: none; }
  /* the name wins; the status gives way (full text in its tooltip) */
  .info .n { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; max-width: 70%; }
  .info .st { margin-left: auto; color: var(--secondary-text-color); white-space: nowrap; flex: 1 1 0; min-width: 0;
              overflow: hidden; text-overflow: ellipsis; text-align: right; }
  .info .st.alert { color: ${COLORS.alert}; font-weight: 500; }
  .missing { padding: calc(8px * var(--k)); color: var(--secondary-text-color); }

  /* full-window view: a modal <dialog> sits in the browser's top layer, above everything */
  dialog.full { padding: 0; margin: 0; border: none; width: 100vw; height: 100vh; height: 100dvh; max-width: none; max-height: none;
                background: #000; color: #fff; overflow: hidden; }
  dialog.full::backdrop { background: rgba(0, 0, 0, 0.92); }
  .fbar { position: absolute; top: 0; left: 0; right: 0; z-index: 2; display: flex; align-items: center; gap: 8px;
          padding: 8px 10px; background: linear-gradient(rgba(0, 0, 0, 0.7), transparent); font-family: var(--paper-font-body1_-_font-family, inherit); }
  .fbar .fn { font-size: 1.1em; font-weight: 500; flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .fbar .badge { font-size: 0.8em; }
  .fbtn { width: 40px; height: 40px; border-radius: 50%; border: none; background: rgba(255, 255, 255, 0.12); color: #fff;
          display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none; padding: 0; }
  .fbtn:hover { background: rgba(255, 255, 255, 0.25); }
  .fbtn[hidden] { display: none; }
  .fbtn ha-icon { --mdc-icon-size: 24px; }
  .fstage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
  .fstage > * { width: 100%; height: 100%; display: block; }
  .fstage .offline { font-size: 1.1em; }
`;

class CamerasCard extends HTMLElement {
  static getStubConfig(hass) {
    const ids = Object.keys((hass && hass.states) || {}).filter((id) => id.startsWith("camera."));
    return { cameras: ids.slice(0, MAX_CAMERAS) };
  }

  setConfig(config) {
    this._config = config || {};
    const list = Array.isArray(this._config.cameras) ? this._config.cameras : [];
    this._cams = list
      .map((c) => (typeof c === "string" ? { entity: c } : c && typeof c === "object" ? { ...c } : null))
      .filter((c) => c && typeof c.entity === "string" && c.entity)
      .slice(0, MAX_CAMERAS);
    this._used = new Set(
      this._cams.flatMap((c) => [c.entity, c.full, ...DETECTIONS.map(([k]) => c[k])].filter((v) => typeof v === "string"))
    );
    this._seen = new Map();
    this._built = false;
    if (this._hass) this._update();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    let changed = first || !this._built;
    for (const id of this._used) {
      if (this._seen.get(id) !== hass.states[id]) {
        this._seen.set(id, hass.states[id]);
        changed = true;
      }
    }
    // camera images need every hass update (access tokens rotate)
    if (this._el) for (const t of this._el.tiles) if (t.img) t.img.hass = hass;
    if (changed) this._update();
  }

  connectedCallback() {
    const grid = this.shadowRoot && this.shadowRoot.querySelector(".grid");
    if (this._ro && grid) this._ro.observe(grid);
  }

  disconnectedCallback() {
    this._closeFull();
    if (this._ro) this._ro.disconnect();
  }

  getCardSize() {
    const n = (this._cams || []).length;
    return 2 + Math.ceil(n / 2) * 4;
  }

  // ---- values -----------------------------------------------------------
  t(key) {
    return (I18N[this._lang] || I18N.en)[key] || I18N.en[key] || key;
  }

  available(id) {
    const st = id && this._hass && this._hass.states[id];
    return !!st && !BAD_STATES.has(String(st.state).toLowerCase());
  }

  name(i) {
    const c = this._cams[i];
    const st = this._hass && this._hass.states[c.entity];
    return c.name || (st && st.attributes.friendly_name) || c.entity;
  }

  // active detections of camera i, highest priority first
  active(i) {
    const c = this._cams[i];
    return DETECTIONS.filter(([k]) => {
      const st = c[k] && this._hass.states[c[k]];
      return st && st.state === "on";
    });
  }

  // when the last detection ended (or started), from the detection sensors
  lastDetection(i) {
    const c = this._cams[i];
    let last = null;
    for (const [k] of DETECTIONS) {
      const st = c[k] && this._hass.states[c[k]];
      if (st && !BAD_STATES.has(st.state)) {
        const t = Date.parse(st.last_changed);
        if (Number.isFinite(t) && (last === null || t > last)) last = t;
      }
    }
    return last;
  }

  // ---- rendering --------------------------------------------------------
  _build() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const cfg = this._config || {};
    const details = cfg.details !== false;
    const cols = num(cfg.columns);
    const ar = String(cfg.aspect_ratio || "16:9").replace(/[:x]/, " / ");
    const tile = (c, i) => `
      <div class="cam" data-i="${i}" role="button" tabindex="0">
        <div class="frame">
          <div class="offline" data-f="off" hidden><ha-icon icon="mdi:video-off-outline"></ha-icon><span>${esc(this.t("unavailable"))}</span></div>
          <div class="badges" data-f="badges"></div>
          <div class="zoom" title="${esc(this.t("fullscreen"))}"><ha-icon icon="mdi:arrow-expand"></ha-icon></div>
          <div class="label" data-f="label" ${details ? "hidden" : ""}></div>
        </div>
        <div class="info" ${details ? "" : "hidden"}><span class="dot"></span><span class="n" data-f="n"></span><span class="st" data-f="st"></span></div>
      </div>`;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <ha-card><div class="inner">
        ${details ? `<div class="head">
          <div class="title">${esc(cfg.title || this.t("title"))}</div>
          <span class="chip" data-chip="online"><ha-icon icon="mdi:cctv"></ha-icon><span></span></span>
          <span class="chip" data-chip="det"><ha-icon icon="mdi:check-circle"></ha-icon><span></span></span>
        </div>` : ""}
        ${this._cams.length
          ? `<div class="grid" style="--ar:${esc(ar)};${cols ? `--cols:repeat(${clamp(Math.round(cols), 1, 4)}, minmax(0, 1fr))` : ""}">${this._cams.map(tile).join("")}</div>`
          : `<div class="missing">${this.t("missing")}</div>`}
      </div></ha-card>
      <dialog class="full">
        <div class="fstage"></div>
        <div class="fbar">
          <span class="fn"></span><span class="badges" data-f="fbadges" style="position:static"></span>
          <button class="fbtn" data-a="prev" title="${esc(this.t("prev"))}"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
          <button class="fbtn" data-a="next" title="${esc(this.t("next"))}"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
          <button class="fbtn" data-a="fs" title="${esc(this.t("fullscreen"))}"><ha-icon icon="mdi:fullscreen"></ha-icon></button>
          <button class="fbtn" data-a="close" title="${esc(this.t("close"))}"><ha-icon icon="mdi:close"></ha-icon></button>
        </div>
      </dialog>`;
    const root = this.shadowRoot;
    // without `columns`, pick how many fit; four cameras go 4 / 2 / 1 across, never 3 + 1
    if (this._ro) this._ro.disconnect();
    this._ro = null;
    const grid = root.querySelector(".grid");
    if (grid && !cols && window.ResizeObserver) {
      this._ro = new ResizeObserver((entries) => {
        const k = clamp(num(this._config.scale) ?? 1.1, 0.5, 3);
        const width = entries[0].contentRect.width;
        const n = this._cams.length;
        const gap = 10 * k;
        let c = clamp(Math.floor((width + gap) / (150 * k + gap)), 1, n);
        if (n === 4 && c === 3) c = 2;
        const value = `repeat(${c}, minmax(0, 1fr))`;
        if (grid.style.getPropertyValue("--cols") !== value) grid.style.setProperty("--cols", value);
      });
      this._ro.observe(grid);
    }
    this._el = {
      online: root.querySelector('[data-chip="online"]'),
      det: root.querySelector('[data-chip="det"]'),
      tiles: [...root.querySelectorAll(".cam")].map((el) => {
        const f = {};
        el.querySelectorAll("[data-f]").forEach((n) => (f[n.dataset.f] = n));
        const open = () => this._openFull(Number(el.dataset.i));
        el.addEventListener("click", open);
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open();
          }
        });
        return { el, f, frame: el.querySelector(".frame"), img: null, imgKey: null };
      }),
      dialog: root.querySelector("dialog.full"),
    };
    const dlg = this._el.dialog;
    dlg.addEventListener("close", () => this._closeFull());
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") this._step(-1);
      if (e.key === "ArrowRight") this._step(1);
    });
    dlg.querySelector('[data-a="close"]').addEventListener("click", () => dlg.close());
    dlg.querySelector('[data-a="prev"]').addEventListener("click", () => this._step(-1));
    dlg.querySelector('[data-a="next"]').addEventListener("click", () => this._step(1));
    dlg.querySelector('[data-a="fs"]').addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (dlg.requestFullscreen) dlg.requestFullscreen().catch(() => {});
    });
    this._built = true;
    loadCameraElements().then(() => this._update());
  }

  _update() {
    if (!this._config || !this._hass) return;
    const lang = this._config.language || (this._hass.locale && this._hass.locale.language) || this._hass.language || "en";
    const newLang = String(lang).toLowerCase().startsWith("pl") ? "pl" : "en";
    if (newLang !== this._lang) {
      this._lang = newLang;
      this._built = false;
    }
    const k = num(this._config.scale) ?? 1.1;
    this.style.setProperty("--k", String(clamp(k, 0.5, 3)));
    applyWidths(this, this._config.min_width, this._config.max_width);
    if (!this._built) this._build();
    if (!this._cams.length) return;

    const ready = !!customElements.get("hui-image");
    const live = this._config.live !== false;
    let online = 0;
    const detected = [];
    this._cams.forEach((c, i) => {
      const t = this._el.tiles[i];
      const ok = this.available(c.entity);
      if (ok) online++;
      const act = this.active(i);
      if (act.length) detected.push(`${this.name(i)}: ${this.t(act[0][0])}`);

      // the picture: a hui-image (live stream or snapshots), replaced only when it has to be
      const key = ok && ready ? `${c.entity}|${live}` : null;
      if (key !== t.imgKey) {
        if (t.img) t.img.remove();
        t.img = null;
        if (key) {
          const img = document.createElement("hui-image");
          img.hass = this._hass;
          img.entity = c.entity;
          img.cameraImage = c.entity;
          img.cameraView = live ? "live" : "auto";
          img.fitMode = "cover";
          t.frame.prepend(img);
          t.img = img;
        }
        t.imgKey = key;
      }
      t.f.off.hidden = ok;

      const color = !ok ? COLORS.idle : act.length ? COLORS.alert : COLORS.live;
      t.el.style.setProperty("--c", color);
      t.f.badges.innerHTML = act
        .map(([key2, icon]) => `<span class="badge"><ha-icon icon="${icon}"></ha-icon>${esc(this.t(key2))}</span>`)
        .join("");
      t.f.n.textContent = this.name(i);
      t.f.label.textContent = this.name(i);
      let status;
      if (!ok) status = this.t("unavailable");
      else if (act.length) status = act.map(([key2]) => this.t(key2)).join(", ");
      else {
        const last = this.lastDetection(i);
        status = last ? `${this.t("last")} ${hhmm(last)}` : this.t(live ? "live" : "snapshot");
      }
      t.f.st.textContent = status;
      t.f.st.title = status;
      t.f.st.classList.toggle("alert", ok && act.length > 0);
    });

    if (this._el.online) {
      this._el.online.querySelector("span").textContent = `${online}/${this._cams.length} ${this.t("online")}`;
      const det = this._el.det;
      det.classList.toggle("alarm", detected.length > 0);
      det.querySelector("ha-icon").setAttribute("icon", detected.length ? "mdi:motion-sensor" : "mdi:check-circle");
      det.querySelector("span").textContent = detected.length ? detected.join(", ") : this.t("calm");
    }
    if (this._fullIndex !== undefined && this._fullIndex !== null) this._renderFull(false);
  }

  // ---- full-window view ---------------------------------------------------
  _openFull(i) {
    const dlg = this._el && this._el.dialog;
    if (!dlg) return;
    this._fullIndex = i;
    this._fullKey = null;
    this._renderFull(true);
    if (!dlg.open) dlg.showModal();
  }

  _step(d) {
    if (this._fullIndex === null || this._fullIndex === undefined) return;
    const n = this._cams.length;
    this._fullIndex = (this._fullIndex + d + n) % n;
    this._renderFull(true);
  }

  _renderFull(force) {
    const dlg = this._el.dialog;
    const i = this._fullIndex;
    const c = this._cams[i];
    const id = c.full || c.entity;
    const ok = this.available(id);
    const stage = dlg.querySelector(".fstage");
    const key = `${id}|${ok}|${!!customElements.get("ha-camera-stream")}`;
    if (force || key !== this._fullKey) {
      this._fullKey = key;
      stage.innerHTML = "";
      if (ok && customElements.get("ha-camera-stream")) {
        const s = document.createElement("ha-camera-stream");
        s.hass = this._hass;
        s.stateObj = this._hass.states[id];
        s.controls = true;
        s.muted = true;
        s.allowExoPlayer = true;
        s.fitMode = "contain";
        stage.appendChild(s);
        this._fullStream = s;
      } else if (ok) {
        // no stream element available: a full-size picture that refreshes like the tiles
        const img = document.createElement("hui-image");
        img.hass = this._hass;
        img.entity = id;
        img.cameraImage = id;
        img.cameraView = "live";
        img.fitMode = "contain";
        stage.appendChild(img);
        this._fullStream = img;
      } else {
        stage.innerHTML = `<div class="offline"><ha-icon icon="mdi:video-off-outline"></ha-icon><span>${esc(this.t("unavailable"))}</span></div>`;
        this._fullStream = null;
      }
    } else if (this._fullStream) {
      this._fullStream.hass = this._hass;
      if ("stateObj" in this._fullStream) this._fullStream.stateObj = this._hass.states[id];
    }
    dlg.querySelector(".fn").textContent = this.name(i);
    dlg.querySelector('[data-f="fbadges"]').innerHTML = this.active(i)
      .map(([k2, icon]) => `<span class="badge"><ha-icon icon="${icon}"></ha-icon>${esc(this.t(k2))}</span>`)
      .join("");
    const multi = this._cams.length > 1;
    dlg.querySelector('[data-a="prev"]').hidden = !multi;
    dlg.querySelector('[data-a="next"]').hidden = !multi;
  }

  _closeFull() {
    this._fullIndex = null;
    this._fullStream = null;
    const dlg = this._el && this._el.dialog;
    if (!dlg) return;
    dlg.querySelector(".fstage").innerHTML = ""; // stops the stream
    if (document.fullscreenElement === dlg) document.exitFullscreen().catch(() => {});
    if (dlg.open) dlg.close();
  }
}

// Light version: the pictures only, with the names on them, without the header and status rows.
class CamerasCardLight extends CamerasCard {
  setConfig(config) {
    super.setConfig({ ...(config || {}), details: false });
  }
}

if (!customElements.get("cameras-card")) {
  customElements.define("cameras-card", CamerasCard);
  customElements.define("cameras-card-light", CamerasCardLight);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "cameras-card",
    name: "Cameras",
    description: "Up to four cameras with detection badges; click for a full-window, full-resolution view.",
    preview: false,
  });
  window.customCards.push({
    type: "cameras-card-light",
    name: "Cameras (light)",
    description: "Up to four cameras, pictures only; click for a full-window view.",
    preview: false,
  });
}
