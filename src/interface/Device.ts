import { Action } from '../enum/Action';
import { DeviceType } from '../enum/DeviceType';
import { Properties } from './Properties';

export interface Device {
  // Bond API properties
  id: string;
  name: string;
  type: DeviceType;
  subtype?: string;
  location: string;
  actions: Action[];
  properties: Properties;
  commands: Command[] | undefined;

  // homebridge-bond properties
  uniqueId: string;
  bondId: string;
}

export interface Command {
  name: string;
  action: Action;
  argument: number | null;
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace Device {
  export function displayName(device: Device): string {
    return device.location ? `${device.location} ${device.name}` : device.name;
  }

  export function isSupported(device: Device): boolean {
    const supported = [DeviceType.CeilingFan, DeviceType.Generic, DeviceType.Fireplace, DeviceType.Shades, DeviceType.Light];
    return supported.includes(device.type);
  }

  export function HasDimmer(device: Device): boolean {
    const dimmer = [Action.StartDimmer];
    return device.actions.some(r => dimmer.includes(r));
  }

  export function HasSeparateDimmers(device: Device): boolean {
    const required = [Action.StartIncreasingBrightness, Action.StartDecreasingBrightness];
    return required.every(r => device.actions.includes(r));
  }

  // Values match the light fields in Bond's device state.
  export enum LightField {
    Light = 'light',
    UpLight = 'up_light',
    DownLight = 'down_light',
  }

  const lightActions: Record<LightField, { on: Action; off: Action; toggle: Action }> = {
    [LightField.Light]: { on: Action.TurnLightOn, off: Action.TurnLightOff, toggle: Action.ToggleLight },
    [LightField.UpLight]: { on: Action.TurnUpLightOn, off: Action.TurnUpLightOff, toggle: Action.ToggleUpLight },
    [LightField.DownLight]: { on: Action.TurnDownLightOn, off: Action.TurnDownLightOff, toggle: Action.ToggleDownLight },
  };

  // A light can be controlled with its toggle action or with both explicit on/off actions.
  export function canControlLight(device: Device, field: LightField): boolean {
    const { on, off, toggle } = lightActions[field];
    return device.actions.includes(toggle) || (device.actions.includes(on) && device.actions.includes(off));
  }

  // Prefer the explicit on/off action: a toggle flips whatever the light is actually
  // doing, so it inverts the controls once Bond's tracked state drifts.
  export function lightPowerAction(device: Device, field: LightField, on: boolean): Action {
    const actions = lightActions[field];
    const explicit = on ? actions.on : actions.off;
    return device.actions.includes(explicit) ? explicit : actions.toggle;
  }

  export function CFhasLightbulb(device: Device): boolean {
    return canControlLight(device, LightField.Light);
  }

  export function CFhasUpDownLight(device: Device): boolean {
    return canControlLight(device, LightField.UpLight) && canControlLight(device, LightField.DownLight);
  }

  export function canSetSpeed(device: Device): boolean {
    const required = [Action.SetSpeed];
    const hasSetSpeed = required.every(r => device.actions.includes(r));
    const hasMaxSpeed = device.properties.max_speed !== undefined;
    return hasSetSpeed && hasMaxSpeed;
  }

  export function canIncreaseDecreaseSpeed(device: Device): boolean {
    const required = [Action.IncreaseSpeed, Action.DecreaseSpeed];
    return required.every(r => device.actions.includes(r));
  }

  export function hasOffOn(device: Device): boolean {
    const required = [Action.TurnOff, Action.TurnOn];
    return required.every(r => device.actions.includes(r));
  }

  export function hasReverseSwitch(device: Device): boolean {
    const required = [Action.ToggleDirection];
    return required.every(r => device.actions.includes(r));
  }

  export function GXhasToggle(device: Device): boolean {
    const fan = [Action.TogglePower];
    return device.actions.some(r => fan.includes(r));
  }

  export function FPhasToggle(device: Device): boolean {
    const fan = [Action.TogglePower];
    return device.actions.some(r => fan.includes(r));
  }

  // A fireplace can be powered on/off with either TogglePower or TurnOn + TurnOff.
  export function FPhasPower(device: Device): boolean {
    return FPhasToggle(device) || hasOffOn(device);
  }

  export function FPhasFlame(device: Device): boolean {
    return device.actions.includes(Action.SetFlame) && FPhasPower(device);
  }

  export function FPcanIncreaseDecreaseFlame(device: Device): boolean {
    const required = [Action.IncreaseFlame, Action.DecreaseFlame];
    return required.every(r => device.actions.includes(r));
  }

  export function MShasToggle(device: Device): boolean {
    const fan = [Action.ToggleOpen];
    return device.actions.some(r => fan.includes(r));
  }

  export function MShasOpenClose(device: Device): boolean {
    const required = [Action.Open, Action.Close];
    return required.every(r => device.actions.includes(r));
  }

  // A shade can be opened/closed with ToggleOpen or with discrete Open + Close.
  export function MScanOpenClose(device: Device): boolean {
    return MShasToggle(device) || MShasOpenClose(device);
  }

  // Shades without SetPosition but with Preset show their preset ("My" on Somfy) as
  // 50%, and any partial slider position sends Preset (#200, #262).
  export function MSusesPresetPosition(device: Device): boolean {
    return !MShasPosition(device) && MShasPreset(device);
  }

  export function MShasPreset(device: Device): boolean {
    const required = [Action.Preset];
    return required.every(r => device.actions.includes(r));
  }

  export function LThasLightbulb(device: Device): boolean {
    return canControlLight(device, LightField.Light);
  }

  export function LThasBrightness(device: Device): boolean {
    const required = [Action.SetBrightness, Action.TurnLightOff];
    return required.every(r => device.actions.includes(r));
  }

  export function fanSpeeds(device: Device): number[] {
    if (device.commands) {
      const values = device.commands
        .filter(cmd => {
        // Find all of the commands associated with speed
          return cmd.action === Action.SetSpeed;
        })
        .sort((a, b) => a.argument! - b.argument!)
        .map(cmd => {
        // map down to the raw argument values from that command
          return cmd.argument || 0;
        });

      return values.sort((a, b) => a - b);
    } else if (device.properties.max_speed === undefined || device.properties.max_speed === null) {
      return [];
    } else {
      // Assume speeds 1 - max_speed
      const max_speed = device.properties.max_speed;
      const vals = Array(max_speed)
        .fill(1)
        .map((x, y) => x + y);
      return vals.sort((a, b) => a - b);
    }
  }

  export function MShasPosition(device: Device): boolean {
    const required = [Action.SetPosition];
    return required.every(r => device.actions.includes(r));
  }

  export function MSisAwning(device: Device): boolean {
    return device.subtype === 'AWNING';
  }

  export function MShasOpen(device: Device): boolean {
    return device.actions.includes(Action.Open);
  }

  export function MShasClose(device: Device): boolean {
    return device.actions.includes(Action.Close);
  }

  // Bond exposes the shade "stop" action as `Hold`.
  export function MShasStop(device: Device): boolean {
    return device.actions.includes(Action.Hold);
  }
}
