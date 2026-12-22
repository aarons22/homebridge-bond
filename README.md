[![verified-by-homebridge](https://badgen.net/badge/homebridge/verified/purple)](https://github.com/homebridge/homebridge/wiki/Verified-Plugins)
[![npm](https://badgen.net/npm/v/homebridge-bond)](https://www.npmjs.com/package/homebridge-bond)
[![npm](https://badgen.net/npm/dt/homebridge-bond)](https://www.npmjs.com/package/homebridge-bond)

# homebridge-bond

Bond plug-in for [Homebridge](https://github.com/nfarina/homebridge) using the [Bond V2 API](http://docs-local.appbond.com).

## Features

This plugin currently supports the following devices and features:

- Multiple Bonds
- Supported Devices
  - Ceiling Fan
    - Light on/off. Uses explicit `TurnLightOn`/`TurnLightOff` when the Bond has them, so HomeKit stays correct even if Bond's tracked state drifts.
    - Up/Down light (explicit on/off actions preferred the same way)
    - Fan Speeds 1-8 (dynamic based on bond configuration)
    - Light Dimming
  - Blinds
    - Open / Close. Uses explicit `Open`/`Close` when the Bond has them instead of `ToggleOpen`.
    - Position slider (when the Bond supports `SetPosition`)
    - Preset ("My" on Somfy) for shades without position control, shown as 50% — see [Shades with a preset but no position control](#shades-with-a-preset-but-no-position-control)
  - Generic Device
    - On / Off (appears as switch in HomeKit)
  - Fireplace
    - Flame On / Off (appears as switch in HomeKit). Uses explicit `TurnOn`/`TurnOff` when the Bond has them, so HomeKit stays correct even if Bond's tracked state drifts.
    - Flame level (appears as a dimmable light when the Bond supports `SetFlame`)
    - Flame Up / Flame Down buttons (when the Bond has `IncreaseFlame`/`DecreaseFlame` but not `SetFlame`)


### Shades with a preset but no position control

This applies to shades whose Bond device has `Preset` but not `SetPosition`, which is typical of Somfy RTS shades (the "My" button). It's a deliberate design choice, not the only possible fix, so here's how it works and why.

**The problem ([#200](https://github.com/aarons22/homebridge-bond/issues/200), [#262](https://github.com/aarons22/homebridge-bond/issues/262)).** Bond only tracks whether such a shade is open or closed. After a Preset, the shade is partly open, but Bond reports it as `open`, so HomeKit showed it fully open. HomeKit then had no way to open it the rest of the way: tapping the tile closes it, dragging to 100% does nothing because it's already at 100%, and Siri or scenes that open it send nothing. On Somfy, "My" is also the stop command, and Bond's API reports a shade as `open` after a stop too.

**What the plugin does:**

| In HomeKit | Sent to Bond | Shown in HomeKit |
| --- | --- | --- |
| Slider to 0% | `Close` | 0% |
| Slider to 100% | `Open` | 100% |
| Slider anywhere in between | `Preset`, once the slider has been still for 1.5 s | 50% |
| Preset switch | `Preset`, immediately | 50% |

- While the shade is at its preset, the plugin keeps showing 50% even though Bond reports `open`, until the next Open or Close, or until Bond reports it closed. From 50% you can open or close it normally. This is remembered across Homebridge restarts.
- The slider is continuous. The Home app ignores a coarser step (it only offers fully open or closed), and a shade without position control can't stop at an arbitrary point anyway, so "partly open" means its preset.
- Preset waits for the drag to finish because the Home app sends in-between values while you drag. Sending "My" more than once would stop a moving Somfy shade partway. Ending a drag at 0% or 100% cancels the pending Preset. Moving the slider around the middle while the shade is already at its preset sends nothing.

**Limitations:**

- A Preset or stop from the Bond app or a physical remote still shows the shade as fully open. Bond's push updates only carry device state, so the plugin can't tell that apart from a real Open.
- The plugin reads a device's actions when the accessory is first added. If you add `Preset` (or `Open`/`Close`) to a shade in the Bond app later, remove that accessory from Homebridge's cached accessories so it's added again.

You can view the backlog of features [here](https://github.com/aarons22/homebridge-bond/). Feel free to add a feature request in the Issues tab!

## Installation

### Bond Parameters

| Option             | Required | Explanation |
| ------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ip_address`   | true   | To get your Bond IP Address, follow the instructions [here](https://github.com/aarons22/homebridge-bond/wiki/Get-Bond-IP-Address). |
| `token` | true   | This can be found in the Bond app in your Bond Settings. Scroll down until you see `Local Token`. You can tap on the row to copy to your clipboard. |
| `hide_fan_lights` | false | Array of ceiling fan device IDs on this Bond. Removes light, dimmer and light state switches while retaining fan controls. Remove an ID to restore its lighting services. |
| `hide_device_ids` | false  | Array of device ids to ignore (i.e. `["1111", "2222"]`) |
| `ms_between_actions` | false | Space out actions sent to the Bond by at least this many milliseconds. |

If a fan supplies power to smart bulbs, add its Bond device ID to `hide_fan_lights` on that hub
(for example, `"hide_fan_lights": ["abcd1234"]`) and restart Homebridge. This keeps whole-home
lighting commands from switching off the fan's light circuit through the plugin. Check scenes and
automations that use the light before removing it. The setting leaves the physical light state unchanged.

### Easiest Configuration

For the best experience setting up this plugin, please use [homebridge-config-ui-x](https://www.npmjs.com/package/homebridge-config-ui-x).

### HOOBS Configuration

In HOOBS, you need to provide the bonds (optionally, turn on opt-in features):
```json
[
    {
        "ip_address": "<IP_ADDRESS>",
        "token": "<TOKEN>",
        "hide_device_ids": ["123456"]
    }
]
```

<ins>Example Config in HOOBS:</ins>

![Config](./images/hoobs_configuration.png)

### Basic Configuration

Assuming a global installation of `homebridge`, install the plugin:

`npm i -g homebridge-bond`

Add the `Bond` platform in your homebridge `config.json` file:

```json
"platforms": [
    {
        "platform": "Bond",
        "bonds": [
            {
                "ip_address": "<IP_ADDRESS>",
                "token": "<TOKEN>"
            }
        ],
    }
],
```

NOTE: If you have a "Smart by BOND" fan/device, you will need to add a Bond in the config for _each_ fan/device.

### Optional Platform Parameters

| Option             | Default | Explanation                                                                                                                                                         |
| ------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `include_dimmer`   | false   | If dimming is a valid action on a device, it will be included as additional switch on the accessory. When using this feature, turn the switch on to start dimming. When you reach the brightness level you would like, turn the switch off. |
| `fan_speed_values` | false   | Use fan speed values instead of percentages (i.e. Hey Siri set the Office Fan to 2) |
| `include_toggle_state` | false  | This will add a switch to single-action accessories to toggle the state (i.e. Shades, Fireplace, Generic, Lights). Fan speeds are not eligible for this option. |
| `include_shade_switches` | false | Expose motorized shades as separate Open, Close, and Stop buttons instead of a position slider. Each button is only added when the shade actually reports that action (Stop requires the Bond `Hold` action). |

## Development

I'm more than happy to take PRs if you want to fix a bug you are having or take a shot at adding a new feature you're interested in. To compile the code in realtime, run:

```
npm run dev
```

To use the local version of the plugin in homebridge, I run `npm link` in the directory of the cloned repo.

## Support

If you have general questions about usage, please use the [Discussions](https://github.com/aarons22/homebridge-bond/discussions) tab! If you are unsure if a problem you are having is actually a bug/issue with the plugin, that is a great place to start 😄.
