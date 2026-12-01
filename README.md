# Room Card

A Home Assistant dashboard card for a room: the built-in **area card** in compact
mode with a scrolling row of round buttons underneath. Everything can be set up
in the visual editor.

- Each button's icon, colour and tap behaviour come from the entity's type,
  and any of them can be overridden per button
- Shows the area's temperature and humidity, or any sensors you choose
- Tints the room icon while the room is occupied
- Outlines the card while the room is heating, cooling or running the fan
- Shows a badge when a door (or other alert sensor) in the room is open
- Tapping the card opens the room's pop-up (`#living-room` for `living_room`)

## Requirements

- [custom-card-features](https://github.com/Nerwyn/custom-card-features), for the button row

## Install

1. In Home Assistant, open **Marketplace → ⋮ → Custom repositories**.
2. Add `https://github.com/aaronholsonege/room-card` with type **Dashboard**.
3. Install **Room Card**, then reload the browser.

## Use

Add a card, choose **Room card**, pick the area and add buttons. Or in YAML:

```yaml
type: custom:room-card
area: living_room
buttons:
  - light.living_room_lamps
  - fan.living_room_fan
  - media_player.living_room_tv
  - entity: cover.living_room_shades
  - entity: camera.front_door_last_visitor
```

### Card options

| Option | Default | |
|---|---|---|
| `area` | — | Required |
| `name` | Area name | |
| `icon` | Area icon | |
| `buttons` | none | See below |
| `sensors` | Area's temperature and humidity | Entities shown under the name, joined with `·` |
| `occupancy_entity` | Found in the area | A Magic Areas presence sensor, else an occupancy/presence binary sensor. `none` turns the tint off |
| `occupancy_color` | `green` | Icon colour while occupied |
| `climate_entity` | The area's thermostat | A `climate` entity (uses what it's doing now), or any entity whose state is `heating`, `cooling` or `fan`. `none` turns the outline off |
| `alert_classes` | `[door]` | Binary sensor classes that show a badge when on |
| `navigation_path` | `#<area>` | Where a tap goes |
| `tap_action` | Navigate to `navigation_path` | Replaces the tap entirely |

Any other option, such as `grid_options` or `exclude_entities`, is passed to the
area card.

### Button options

A button can be just an entity ID, or:

| Option | Default | |
|---|---|---|
| `entity` | — | Required |
| `preset` | From the entity's type | `toggle`, `fan`, `media`, `cover`, `lock`, `picture` or `status` |
| `icon` | Preset's icon | |
| `icon_off` | — | With `icon`: shown while inactive |
| `color` | Preset's colour | Colour while active, e.g. `orange` or `#ff9800` |
| `hide_when_inactive` | `false` | Hide the button unless active |
| `tap_action`, `hold_action`, `double_tap_action` | Preset's | Standard Home Assistant actions |
| `styles` | — | Replace the button's CSS entirely (custom-card-features templates) |

### Presets

| Preset | Used for | Active when | Icon | Tap | Hold |
|---|---|---|---|---|---|
| `toggle` | lights, switches, anything else | on | Entity's icon | Toggle | Details |
| `fan` | fans | on (spins) | Fan / fan off | Toggle | Details |
| `media` | media players | on, playing, paused | TV off / play / pause / on | Details | — |
| `cover` | covers | Shades: lowered. Garage, doors: open | Garage, shade, door or shutter | Details | — |
| `lock` | locks | unlocked (red) | Lock / unlocked | Details | — |
| `picture` | cameras, images, people | — | The entity's picture | Details | — |
| `status` | sensors, binary sensors | on, open, home, detected | Entity's icon | Details | — |

A switch that runs a fan can use `preset: fan` to get the spinning icon.

## Upgrading from 0.1

`presence_entity`, `hvac_entity` and `popup` still work; they are now
`occupancy_entity`, `climate_entity` and `navigation_path`. card-mod is no longer
needed. The defaults for occupancy and heating/cooling are now found from the
area instead of fixed entity names.
