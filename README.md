# Room Card

A Home Assistant dashboard card for a room: the built-in **area card** in compact
mode with a scrolling row of round buttons underneath, styled from one place.

You list a room's devices; the card works out how each button looks and behaves:

| Device | Icon | When active | Tap | Hold |
|---|---|---|---|---|
| Light, switch, anything that toggles | Its own icon (or one you set) | Orange | Toggle | Details |
| Fan | Fan / fan-off | Green and spinning | Toggle | — |
| Media player | TV off / play / pause / on | Green | Details | — |

It also adds:

- Temperature and humidity, and door alerts (from the area card)
- A green tint when the room is occupied (a Magic Areas presence sensor by default)
- A coloured outline while the house is heating, cooling or running the fan
- Tapping the card opens the room's pop-up (`#living-room` for `living_room`)

## Requirements

Install these from the Marketplace first:

- [custom-card-features](https://github.com/Nerwyn/custom-card-features) (the button row)
- [card-mod](https://github.com/thomasloven/lovelace-card-mod) (occupancy tint and outline)

## Install

1. In Home Assistant, open **Marketplace → ⋮ → Custom repositories**.
2. Add `https://github.com/aaronholsonege/room-card` with type **Dashboard**.
3. Install **Room Card**, then reload the browser.

## Use

```yaml
type: custom:room-card
area: living_room
buttons:
  - entity: light.living_room_lamps
    icon: mdi:lamps
  - entity: light.living_room_accent_lights
    icon: mdi:led-strip-variant
    icon_off: mdi:led-strip-variant-off
  - fan.living_room_fan
  - media_player.living_room_media_center
  - entity: light.living_room_lights
    icon: mdi:light-recessed
```

A button can be just an entity ID, or an object with any of:

| Option | Meaning |
|---|---|
| `entity` | The entity (required) |
| `icon` | Icon to show |
| `icon_off` | Icon when off (with `icon`, switches between the two) |
| `tap_action` / `hold_action` | Replace the default actions |
| `styles` | Replace the default button CSS |

Card options:

| Option | Default |
|---|---|
| `area` | Required |
| `buttons` | No button row |
| `popup` | `#` + area with `_` replaced by `-` |
| `presence_entity` | `binary_sensor.magic_areas_presence_tracking_<area>_area_state` |
| `hvac_entity` | `sensor.hvac_mode` (states `heating`, `cooling`, `fan`) |

Any other option, such as `grid_options`, `alert_classes`, `sensor_classes` or
`tap_action`, is passed straight to the area card and overrides the defaults.
