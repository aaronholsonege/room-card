/*
 * room-card — a room card for Home Assistant dashboards.
 *
 * Wraps the built-in area card (compact) and adds:
 *   - a row of round buttons (custom-card-features' service-call) whose look
 *     and behaviour come from each entity's type, with per-button overrides
 *   - an icon and secondary line you can override
 *   - a tint while the room is occupied and an outline while heating/cooling
 *   - a tap that opens the room's pop-up
 *
 * See README.md for every option. Needs custom-card-features.
 */

const VERSION = "0.2.2";

/* ------------------------------------------------------------------ helpers */

const THEME_COLORS = new Set([
  "primary", "accent", "red", "pink", "purple", "deep-purple", "indigo", "blue",
  "light-blue", "cyan", "teal", "green", "light-green", "lime", "yellow",
  "amber", "orange", "deep-orange", "brown", "light-grey", "grey", "dark-grey",
  "blue-grey", "black", "white", "disabled",
]);

// Same rule as Home Assistant's own computeCssColor.
function cssColor(color) {
  if (!color) return undefined;
  return THEME_COLORS.has(color) ? `var(--${color}-color)` : color;
}

const areaSlug = (area) => area.replace(/_/g, "-");

const action = (type, entity) =>
  type === "none"
    ? { action: "none" }
    : { action: type, target: { entity_id: entity }, data: {} };

// Entities in an area: directly, or through their device.
function areaEntityIds(hass, areaId) {
  const out = [];
  for (const [id, entry] of Object.entries(hass.entities || {})) {
    if (entry.hidden || entry.entity_category) continue;
    const area =
      entry.area_id || (entry.device_id && hass.devices?.[entry.device_id]?.area_id);
    if (area === areaId) out.push(id);
  }
  return out;
}

/* ------------------------------------------------------------------ buttons */

const PRESETS = ["auto", "toggle", "fan", "media", "cover", "lock", "picture", "status"];

function presetFor(entity) {
  const domain = entity.split(".")[0];
  switch (domain) {
    case "fan":
      return "fan";
    case "media_player":
      return "media";
    case "cover":
      return "cover";
    case "lock":
      return "lock";
    case "camera":
    case "image":
    case "person":
      return "picture";
    case "binary_sensor":
    case "sensor":
      return "status";
    default:
      return "toggle";
  }
}

// Jinja expression that is true while the button should look "active".
const ACTIVE = {
  toggle: `is_state(config.entity, 'on')`,
  fan: `is_state(config.entity, 'on')`,
  media: `is_state(config.entity, ['on', 'playing', 'paused', 'buffering'])`,
  cover:
    `(state_attr(config.entity, 'device_class') in ['shade', 'blind', 'curtain', 'shutter', 'awning'] ` +
    `and ((state_attr(config.entity, 'current_position') is number and state_attr(config.entity, 'current_position') < 100) or is_state(config.entity, 'closed'))) ` +
    `or (state_attr(config.entity, 'device_class') not in ['shade', 'blind', 'curtain', 'shutter', 'awning'] and not is_state(config.entity, 'closed'))`,
  lock: `not is_state(config.entity, 'locked')`,
  status: `is_state(config.entity, ['on', 'open', 'home', 'detected'])`,
  picture: `false`,
};

const DEFAULT_COLOR = {
  toggle: "var(--orange-color)",
  fan: "var(--green-color)",
  media: "var(--green-color)",
  cover: "var(--state-cover-active-color)",
  lock: "var(--red-color)",
  status: "var(--state-active-color, var(--amber-color))",
  picture: undefined,
};

// Shown when an entity has no icon of its own (for example while unavailable).
const DOMAIN_ICONS = {
  light: "mdi:lightbulb",
  switch: "mdi:toggle-switch-variant",
  input_boolean: "mdi:toggle-switch-variant",
  binary_sensor: "mdi:radiobox-marked",
  sensor: "mdi:eye",
  camera: "mdi:cctv",
  image: "mdi:image",
  person: "mdi:account-circle",
  script: "mdi:script-text",
  scene: "mdi:palette",
  automation: "mdi:robot",
  vacuum: "mdi:robot-vacuum",
  climate: "mdi:thermostat",
  valve: "mdi:valve",
  siren: "mdi:bullhorn",
  humidifier: "mdi:air-humidifier",
  water_heater: "mdi:water-boiler",
};

const ENTITY_ICON = `{{ state_attr(config.entity, 'icon') or '__FALLBACK__' }}`;

const DEFAULT_ICON = {
  toggle: ENTITY_ICON,
  status: ENTITY_ICON,
  fan: `{{ 'mdi:fan' if is_state(config.entity, 'on') else 'mdi:fan-off' }}`,
  media:
    "{% if is_state(config.entity, 'off') %}mdi:television-off" +
    "{% elif is_state(config.entity, 'playing') %}mdi:television-play" +
    "{% elif is_state(config.entity, 'paused') %}mdi:television-pause" +
    "{% else %}mdi:television{% endif %}",
  cover:
    "{% set dc = state_attr(config.entity, 'device_class') %}" +
    "{% set open = not is_state(config.entity, 'closed') and (state_attr(config.entity, 'current_position') is not number or state_attr(config.entity, 'current_position') > 0) %}" +
    "{% if dc == 'garage' %}{{ 'mdi:garage-open-variant' if open else 'mdi:garage-variant' }}" +
    "{% elif dc in ['shade', 'blind', 'curtain', 'shutter'] %}" +
    "{{ 'mdi:roller-shade-closed' if (state_attr(config.entity, 'current_position') is number and state_attr(config.entity, 'current_position') < 100) or not open else 'mdi:roller-shade' }}" +
    "{% elif dc in ['door', 'gate'] %}{{ 'mdi:door-open' if open else 'mdi:door-closed' }}" +
    "{% else %}{{ 'mdi:window-shutter-open' if open else 'mdi:window-shutter' }}{% endif %}",
  lock: `{{ 'mdi:lock' if is_state(config.entity, 'locked') else 'mdi:lock-open-variant' }}`,
  picture: ENTITY_ICON,
};

const DEFAULT_TAP = {
  toggle: "toggle",
  fan: "toggle",
  media: "more-info",
  cover: "more-info",
  lock: "more-info",
  picture: "more-info",
  status: "more-info",
};

function buttonStyles(preset, color, hideWhenInactive) {
  const active = ACTIVE[preset];
  const hide = hideWhenInactive
    ? `{% if not (${active}) %}\n  display: none;\n  {% endif %}`
    : "";

  if (preset === "picture") {
    return `:host {
  ${hide}
}
ha-icon {
  --mdc-icon-size: calc(var(--feature-height) - 8px);
  /* the icon only reserves space; the picture replaces it */
  color: transparent;
  --icon-primary-color: transparent;
}
ha-icon:after {
  content: '';
  display: block;
  position: absolute;
  width: 100%;
  height: 100%;
  background-image: url({{ state_attr(config.entity, 'entity_picture') }});
  background-size: cover;
  border-radius: 100%;
}`;
  }

  if (preset === "fan") {
    return `:host {
  ${hide}
}
.icon {
  {% if (${active}) %}
  color: ${color};
  animation: room-card-spin 2s linear infinite;
  {% endif %}
}
@keyframes room-card-spin {
  0% { rotate: 0deg; }
  100% { rotate: 360deg; }
}`;
  }

  return `:host {
  ${hide}
  {% if (${active}) %}
  color: ${color};
  {% endif %}
}`;
}

function buildButton(spec) {
  const b = typeof spec === "string" ? { entity: spec } : { ...spec };
  const entity = b.entity;
  if (!entity) throw new Error("room-card: every button needs an entity");

  const preset = b.preset && b.preset !== "auto" ? b.preset : presetFor(entity);
  if (!ACTIVE[preset]) throw new Error(`room-card: unknown preset '${b.preset}'`);
  const color = cssColor(b.color) || DEFAULT_COLOR[preset] || "var(--orange-color)";

  const button = {
    type: "button",
    entity_id: entity,
    styles: b.styles || buttonStyles(preset, color, Boolean(b.hide_when_inactive)),
    tap_action: b.tap_action || action(DEFAULT_TAP[preset], entity),
  };

  if (b.icon && b.icon_off) {
    button.icon = `{{ '${b.icon}' if (${ACTIVE[preset]}) else '${b.icon_off}' }}`;
  } else if (b.icon) {
    button.icon = b.icon;
  } else {
    const fallback = DOMAIN_ICONS[entity.split(".")[0]] || "mdi:circle-outline";
    button.icon = DEFAULT_ICON[preset].replace("__FALLBACK__", fallback);
  }

  if (b.hold_action) button.hold_action = b.hold_action;
  else if (preset === "toggle" || preset === "fan") button.hold_action = action("more-info", entity);
  if (b.double_tap_action) button.double_tap_action = b.double_tap_action;
  if (preset === "picture") button.haptics = false;
  return button;
}

/* -------------------------------------------------------------- area config */

const ROW_STYLES = `:host {
  --feature-border-radius: calc(var(--feature-height) / 2);
  --feature-button-spacing: 8px;
  padding-right: 0;
}
.row {
  display: grid;
  justify-content: flex-start;
  overflow: auto;
  grid-auto-flow: column;
  grid-auto-columns: var(--feature-height);
}`;

// room-card's own keys; everything else is passed to the area card.
const OWN_KEYS = [
  "type", "buttons", "icon", "sensors", "occupancy_entity", "occupancy_color",
  "climate_entity", "popup", "presence_entity", "hvac_entity",
];

// Accept the 0.1 option names too.
function normalize(config) {
  const c = { ...config };
  if (c.presence_entity && !c.occupancy_entity) c.occupancy_entity = c.presence_entity;
  if (c.hvac_entity && !c.climate_entity) c.climate_entity = c.hvac_entity;
  if (c.popup && !c.navigation_path) c.navigation_path = c.popup;
  return c;
}

function buildAreaConfig(config) {
  const c = normalize(config);
  const passthrough = {};
  for (const [k, v] of Object.entries(c)) {
    if (!OWN_KEYS.includes(k)) passthrough[k] = v;
  }
  const navigation = c.navigation_path || `#${areaSlug(c.area)}`;

  const areaConfig = {
    type: "area",
    display_type: "compact",
    sensor_classes: c.sensors && c.sensors.length ? [] : ["temperature", "humidity"],
    alert_classes: ["door"],
    features_position: "bottom",
    vertical: false,
    tap_action: { action: "navigate", navigation_path: navigation },
    ...passthrough,
  };
  delete areaConfig.navigation_path;

  const buttons = c.buttons || [];
  if (buttons.length && !c.features) {
    areaConfig.features = [
      { type: "custom:service-call", entries: buttons.map(buildButton), styles: ROW_STYLES },
    ];
  }
  return areaConfig;
}

/* --------------------------------------------------------------------- card */

const HVAC_COLORS = {
  heating: "var(--state-climate-heat-color)",
  heat: "var(--state-climate-heat-color)",
  cooling: "var(--state-climate-cool-color)",
  cool: "var(--state-climate-cool-color)",
  fan: "var(--state-climate-fan_only-color)",
  fan_only: "var(--state-climate-fan_only-color)",
  drying: "var(--state-climate-dry-color)",
  dry: "var(--state-climate-dry-color)",
};

class RoomCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("room-card-editor");
  }

  static getStubConfig(hass) {
    const area = Object.keys((hass && hass.areas) || {})[0] || "";
    return { area, buttons: [] };
  }

  setConfig(config) {
    if (!config || !config.area) throw new Error("room-card: choose an area");
    this._config = normalize(config);
    this._areaConfig = buildAreaConfig(config);
    this._render();
  }

  async _render() {
    const helpers = await window.loadCardHelpers();
    const card = helpers.createCardElement(this._areaConfig);
    if (this._hass) card.hass = this._hass;
    if (this._layout) card.layout = this._layout;
    this._card = card;
    this.replaceChildren(card);
    this._schedulePatch();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._card) {
      this._card.hass = hass;
      this._schedulePatch();
    }
  }

  set layout(layout) {
    this._layout = layout;
    if (this._card) this._card.layout = layout;
  }

  getCardSize() {
    return this._card && this._card.getCardSize ? this._card.getCardSize() : 2;
  }

  getGridOptions() {
    if (this._card && this._card.getGridOptions) return this._card.getGridOptions();
    return { columns: 6, rows: 2 };
  }

  _schedulePatch() {
    const card = this._card;
    if (!card || !this._hass) return;
    Promise.resolve(card.updateComplete).then(() => this._patch(card));
  }

  _occupancyEntity() {
    const c = this._config;
    if (c.occupancy_entity === "none" || c.occupancy_entity === false) return undefined;
    if (c.occupancy_entity) return c.occupancy_entity;
    const hass = this._hass;
    const magic = `binary_sensor.magic_areas_presence_tracking_${c.area}_area_state`;
    if (hass.states[magic]) return magic;
    return areaEntityIds(hass, c.area).find((id) => {
      const s = hass.states[id];
      return id.startsWith("binary_sensor.") &&
        ["occupancy", "presence"].includes(s?.attributes.device_class);
    });
  }

  _climateEntity() {
    const c = this._config;
    if (c.climate_entity === "none" || c.climate_entity === false) return undefined;
    if (c.climate_entity) return c.climate_entity;
    return areaEntityIds(this._hass, c.area).find((id) => id.startsWith("climate."));
  }

  _hvacColor() {
    const id = this._climateEntity();
    const s = id && this._hass.states[id];
    if (!s) return undefined;
    const value = id.startsWith("climate.") ? s.attributes.hvac_action : s.state;
    return HVAC_COLORS[value];
  }

  _secondary() {
    const hass = this._hass;
    return (this._config.sensors || [])
      .map((id) => hass.states[id])
      .filter((s) => s && !["unavailable", "unknown"].includes(s.state))
      .map((s) => hass.formatEntityState(s))
      .join(" · ");
  }

  // Styles and overrides applied to the area card's own elements.
  _patch(card) {
    if (card !== this._card) return;
    const root = card.shadowRoot;
    const haCard = root && root.querySelector("ha-card");
    if (!haCard) return;
    const c = this._config;
    const hass = this._hass;

    haCard.style.overflow = "hidden";
    const occupancy = this._occupancyEntity();
    const occupied = occupancy && hass.states[occupancy]?.state === "on";
    haCard.style.setProperty(
      "--tile-color",
      occupied ? cssColor(c.occupancy_color) || "var(--green-color)" : ""
    );
    const hvac = this._hvacColor();
    haCard.style.setProperty(
      "--ha-card-box-shadow",
      hvac ? `0 0 0 3px ${hvac}` : ""
    );

    for (const features of root.querySelectorAll("hui-card-features")) {
      features.style.setProperty("padding-right", "0", "important");
    }

    if (c.icon) {
      const icon = root.querySelector("ha-tile-icon");
      if (icon && icon.icon !== c.icon) {
        icon.icon = c.icon;
        icon.iconPath = undefined;
      }
    }

    if (c.sensors && c.sensors.length) {
      const info = root.querySelector("ha-tile-info");
      const text = this._secondary();
      if (info && info.secondary !== text) info.secondary = text;
    }
  }
}

/* ------------------------------------------------------------------- editor */

const COLOR = { ui_color: { include_none: true } };

const BUTTON_FIELDS = {
  entity: { label: "Entity", required: true, selector: { entity: {} } },
  preset: {
    label: "Style",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "auto", label: "Automatic (from entity type)" },
          { value: "toggle", label: "Toggle — light, switch" },
          { value: "fan", label: "Fan — spins when on" },
          { value: "media", label: "Media player — TV icons" },
          { value: "cover", label: "Cover — shade, garage, door" },
          { value: "lock", label: "Lock — alert when unlocked" },
          { value: "picture", label: "Picture — camera or image" },
          { value: "status", label: "Status — sensor" },
        ],
      },
    },
  },
  icon: { label: "Icon", selector: { icon: {} } },
  icon_off: { label: "Icon when off (needs Icon)", selector: { icon: {} } },
  color: { label: "Active colour", selector: COLOR },
  hide_when_inactive: { label: "Hide when inactive", selector: { boolean: {} } },
  tap_action: { label: "Tap action", selector: { ui_action: {} } },
  hold_action: { label: "Hold action", selector: { ui_action: {} } },
};

const SCHEMA = [
  { name: "area", required: true, selector: { area: {} } },
  {
    type: "grid",
    name: "",
    schema: [
      { name: "name", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
    ],
  },
  {
    name: "buttons",
    selector: {
      object: { multiple: true, reorder: true, label_field: "entity", fields: BUTTON_FIELDS },
    },
  },
  {
    type: "expandable",
    name: "",
    title: "Room status",
    icon: "mdi:home-thermometer-outline",
    schema: [
      { name: "sensors", selector: { entity: { multiple: true } } },
      {
        name: "occupancy_entity",
        selector: { entity: { domain: "binary_sensor" } },
      },
      { name: "occupancy_color", selector: COLOR },
      {
        name: "climate_entity",
        selector: { entity: { domain: ["climate", "sensor", "input_select"] } },
      },
      {
        name: "alert_classes",
        selector: {
          select: {
            multiple: true,
            mode: "dropdown",
            custom_value: true,
            options: ["door", "garage_door", "window", "opening", "lock", "moisture", "smoke", "gas", "safety", "problem", "motion", "occupancy"],
          },
        },
      },
    ],
  },
  {
    type: "expandable",
    name: "",
    title: "Interactions",
    icon: "mdi:gesture-tap",
    schema: [
      { name: "navigation_path", selector: { navigation: {} } },
      { name: "tap_action", selector: { ui_action: {} } },
    ],
  },
];

const LABELS = {
  area: "Area",
  name: "Name (default: area name)",
  icon: "Icon (default: area icon)",
  buttons: "Buttons",
  sensors: "Sensors to show (default: the area's temperature and humidity)",
  occupancy_entity: "Occupancy sensor (default: found in the area)",
  occupancy_color: "Colour while occupied",
  climate_entity: "Heating/cooling entity (default: the area's thermostat)",
  alert_classes: "Alert when these sensors are on",
  navigation_path: "Tap opens (default: #area pop-up)",
  tap_action: "Tap action (overrides the above)",
};

const HELPERS = {
  climate_entity:
    "A thermostat (uses what it's doing now), or a sensor whose state is heating, cooling or fan.",
};

class RoomCardEditor extends HTMLElement {
  setConfig(config) {
    const c = normalize(config);
    delete c.presence_entity;
    delete c.hvac_entity;
    delete c.popup;
    // The editor's list works with objects; plain entity IDs become { entity }.
    c.buttons = (c.buttons || []).map((b) => (typeof b === "string" ? { entity: b } : b));
    this._config = c;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
  }

  _render() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => LABELS[s.name] ?? s.name;
      this._form.computeHelper = (s) => HELPERS[s.name];
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const config = { ...ev.detail.value };
        for (const [k, v] of Object.entries(config)) {
          if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0 && k !== "buttons")) {
            delete config[k];
          }
        }
        this._config = config;
        this.dispatchEvent(
          new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true })
        );
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = SCHEMA;
    this._form.data = this._config;
  }
}

/* ----------------------------------------------------------------- register */

if (!customElements.get("room-card")) {
  customElements.define("room-card", RoomCard);
  customElements.define("room-card-editor", RoomCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "room-card",
    name: "Room card",
    description: "Area card with a styled row of device buttons, occupancy and heating/cooling cues.",
    preview: true,
  });
  console.info(`%c room-card ${VERSION} `, "background:#4caf50;color:#fff");
}

export { buildAreaConfig, buildButton, PRESETS };
