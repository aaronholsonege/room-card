/*
 * room-card — a reusable room card for Home Assistant dashboards.
 *
 * Wraps Home Assistant's built-in area card and fills in the shared design:
 * compact layout, temperature/humidity, door alerts, a scrolling row of round
 * buttons (custom-card-features' service-call), the occupancy tint and the
 * heating/cooling outline (card-mod), and a tap that opens the room's pop-up.
 *
 * Minimal config:
 *   type: custom:room-card
 *   area: living_room
 *   buttons:
 *     - light.living_room_lamps
 *     - fan.living_room_fan
 *     - media_player.living_room_media_center
 *
 * Optional:
 *   popup: "#living-room"            # default: "#" + area with _ -> -
 *   presence_entity: binary_sensor.x # default: Magic Areas presence sensor
 *   hvac_entity: sensor.hvac_mode    # heating / cooling / fan outline
 *   buttons:                          # a button can also be an object
 *     - entity: light.accent
 *       icon: mdi:led-strip-variant
 *       icon_off: mdi:led-strip-variant-off
 *       tap_action: { action: more-info }
 *   Any other key (grid_options, alert_classes, sensor_classes, ...) is passed
 *   straight to the area card, overriding the defaults.
 *
 * Needs: custom-card-features (service-call) and card-mod.
 */

const VERSION = "0.1.0";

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

const ON_ORANGE = `:host {
  {% if is_state(config.entity, "on") %}
  color: var(--orange-color);
  {% endif %}
}`;

const FAN_SPIN = `.icon {
  {% if is_state(config.entity, "on") %}
  color: var(--green-color);
  animation: spin 5s linear infinite;
  {% endif %}
}

@keyframes spin {
  0% {rotate: 0deg}
  100% {rotate: 364deg}
}
`;

const MEDIA_GREEN = `.icon {
  {% if is_state(config.entity, ['on', 'playing', 'paused']) %}
  color: var(--green-color);
  {% endif %}
}
`;

const TV_ICON =
  "{% if is_state(config.entity, 'off') %} mdi:television-off " +
  "{% elif is_state(config.entity, 'playing') %} mdi:television-play " +
  "{% elif is_state(config.entity, 'paused') %} mdi:television-pause " +
  "{% else %} mdi:television {% endif %}";

const action = (type, entity) => ({
  action: type,
  target: { entity_id: entity },
  data: {},
});

function buildButton(spec) {
  const b = typeof spec === "string" ? { entity: spec } : { ...spec };
  const entity = b.entity;
  if (!entity) throw new Error("room-card: every button needs an entity");
  const domain = entity.split(".")[0];

  const button = { type: "button", entity_id: entity };

  if (domain === "fan") {
    button.icon = "{{ 'mdi:fan' if is_state(config.entity, 'on') else 'mdi:fan-off' }}";
    button.styles = FAN_SPIN;
    button.tap_action = action("toggle", entity);
  } else if (domain === "media_player") {
    button.icon = TV_ICON;
    button.styles = MEDIA_GREEN;
    button.tap_action = action("more-info", entity);
  } else {
    // lights, switches, input_booleans and anything else that toggles
    button.styles = ON_ORANGE;
    button.tap_action = action("toggle", entity);
    button.hold_action = action("more-info", entity);
  }

  if (b.icon && b.icon_off) {
    button.icon = `{{ '${b.icon}' if is_state(config.entity, 'on') else '${b.icon_off}' }}`;
  } else if (b.icon) {
    button.icon = b.icon;
  }
  if (b.styles) button.styles = b.styles;
  if (b.tap_action) button.tap_action = b.tap_action;
  if (b.hold_action) button.hold_action = b.hold_action;
  return button;
}

function cardStyle(presence, hvac) {
  return `ha-card {
  overflow: hidden;
  {% if (is_state('${presence}', 'on')) %}
  --tile-color: var(--green-color);
  {% endif %}
  --ha-card-box-shadow: 0 0 0 3px var(--room-color, transparent);
  {% if (is_state('${hvac}', 'heating')) %}
  --room-color: var(--state-climate-heat-color);
  {% elif (is_state('${hvac}', 'cooling')) %}
  --room-color: var(--state-climate-cool-color);
  {% elif (is_state('${hvac}', 'fan')) %}
  --room-color: var(--state-climate-fan_only-color);
  {% endif %}
}
hui-card-features {
  padding-right: 0 !important;
}
`;
}

// Keys that belong to room-card and are not passed to the area card.
const OWN_KEYS = ["type", "buttons", "popup", "presence_entity", "hvac_entity"];

function buildAreaConfig(config) {
  const area = config.area;
  const presence =
    config.presence_entity ||
    `binary_sensor.magic_areas_presence_tracking_${area}_area_state`;
  const hvac = config.hvac_entity || "sensor.hvac_mode";
  const popup = config.popup || `#${area.replace(/_/g, "-")}`;

  const passthrough = {};
  for (const [k, v] of Object.entries(config)) {
    if (!OWN_KEYS.includes(k)) passthrough[k] = v;
  }

  const areaConfig = {
    type: "area",
    display_type: "compact",
    sensor_classes: ["temperature", "humidity"],
    alert_classes: ["door"],
    features_position: "bottom",
    vertical: false,
    tap_action: { action: "navigate", navigation_path: popup },
    card_mod: { style: cardStyle(presence, hvac) },
    ...passthrough,
  };

  const buttons = config.buttons || [];
  if (buttons.length && !config.features) {
    areaConfig.features = [
      {
        type: "custom:service-call",
        entries: buttons.map(buildButton),
        styles: ROW_STYLES,
      },
    ];
  }
  return areaConfig;
}

class RoomCard extends HTMLElement {
  setConfig(config) {
    if (!config || !config.area) {
      throw new Error("room-card: 'area' is required");
    }
    this._config = config;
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
  }

  set hass(hass) {
    this._hass = hass;
    if (this._card) this._card.hass = hass;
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

  static getStubConfig(hass) {
    const area = Object.keys((hass && hass.areas) || {})[0] || "living_room";
    return { area, buttons: [] };
  }
}

if (!customElements.get("room-card")) {
  customElements.define("room-card", RoomCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "room-card",
    name: "Room card",
    description: "Area card with the shared room design and a row of buttons.",
  });
  console.info(`%c room-card ${VERSION} `, "background:#4caf50;color:#fff");
}

export { buildAreaConfig };
