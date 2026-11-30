import { Bond, BondState } from './interface/Bond';
import { BondPlatform } from './platform';
import { Device } from './interface/Device';
import { Characteristic, PlatformAccessory, Service } from 'homebridge';
import { Observer } from './Observer';

// iOS 16+ only shows a service's Name for the accessory's primary service;
// other services fall back to generic labels ("Switch", "Switch 2", ...)
// unless ConfiguredName is set.
//
// Service names are prefixed with the accessory name (e.g. "Living Room Fan Up
// Light") because removal code looks services up by that name, but the prefix is
// redundant in the Home app, which shows these inside the accessory. So the
// ConfiguredName drops it ("Up Light"). A service named exactly after the
// accessory keeps the full name.
//
// Only set it when empty, or when it still holds the old unshortened default, so a
// name the user chose in the Home app (persisted in the accessory cache) is kept.
export function setDefaultConfiguredName(platform: BondPlatform, accessory: PlatformAccessory, service: Service, name: string) {
  const prefix = `${accessory.displayName} `;
  const shortName = name.startsWith(prefix) && name.length > prefix.length ? name.slice(prefix.length) : name;

  const configuredName = platform.Characteristic.ConfiguredName;
  if (!service.testCharacteristic(configuredName)) {
    service.addOptionalCharacteristic(configuredName);
  }
  const characteristic = service.getCharacteristic(configuredName);
  if (!characteristic.value || characteristic.value === name) {
    characteristic.updateValue(shortName);
  }
}

// Some Bond actions (SetFlame, SetSpeed) turn the device on by themselves.
// HomeKit often sends On together with the level (dragging a slider up from off),
// and HAP runs both write handlers concurrently. Following the level write with a
// separate "turn on" is redundant at best, and on devices whose "on" command is
// really an RF toggle it switches the device straight back off. The power handler
// calls wasJustTurnedOn() to skip its own command in that case.
export class ImplicitPowerOn {
  // How long to wait for a concurrent level write from the same HomeKit request,
  // and how recent a level write must be to count.
  static settleMs = 100
  static windowMs = 1000

  private lastWriteAt = 0

  markLevelWrite() {
    this.lastWriteAt = Date.now();
  }

  async wasJustTurnedOn(): Promise<boolean> {
    await new Promise(resolve => setTimeout(resolve, ImplicitPowerOn.settleMs));
    return Date.now() - this.lastWriteAt < ImplicitPowerOn.windowMs;
  }
}

export class FanService {
  on: Characteristic
  rotationSpeed?: Characteristic
  rotationDirection?: Characteristic

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory) {
    let service = accessory.getService(platform.Service.Fan);
    const device: Device = accessory.context.device;
    if (service === undefined) {
      service = accessory.addService(platform.Service.Fan, accessory.displayName);
    }

    this.on = service.getCharacteristic(platform.Characteristic.On);
    if (Device.canSetSpeed(device)) {
      this.rotationSpeed = service.getCharacteristic(platform.Characteristic.RotationSpeed);
    }

    if (Device.hasReverseSwitch(device)) {
      this.rotationDirection = service.getCharacteristic(platform.Characteristic.RotationDirection);
    }
  }
}

export class LightbulbService {
  on: Characteristic
  brightness?: Characteristic
  subType?: string

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory,
    name: string,
    subType?: string) {
    let service = accessory.getService(platform.Service.Lightbulb);
    const device: Device = accessory.context.device;
    if (subType) {
      service = accessory.getServiceById(platform.Service.Lightbulb, subType);
    }

    if (service === undefined) {
      service = accessory.addService(platform.Service.Lightbulb, name, subType);
    }
    setDefaultConfiguredName(platform, accessory, service, name);

    this.on = service.getCharacteristic(platform.Characteristic.On);

    const brightness = service.getCharacteristic(platform.Characteristic.Brightness);
    if (Device.LThasBrightness(device)) {
      this.brightness = brightness;
    } else {
      // Fixing bug from 3.1.0 where brightness was added to lights unintentionally
      service.removeCharacteristic(brightness);
    }

    this.subType = subType;
  }

  updateState(state: BondState) {
    if (this.subType === 'UpLight') {
      this.on.updateValue(state.up_light === 1 && state.light === 1);
    } else if (this.subType === 'DownLight') {
      this.on.updateValue(state.down_light === 1 && state.light === 1);
    } else {
      this.on.updateValue(state.light === 1);
    }

    if (this.brightness && state.brightness) {
      this.brightness.updateValue(state.brightness);
    }
  }

  observe(platform: BondPlatform, bond: Bond, accessory: PlatformAccessory) {
    const device: Device = accessory.context.device;
    this.observeLight(platform, bond, device, accessory);
    this.observeLightBrightness(platform, bond, device, accessory);
  }

  private observeLight(platform: BondPlatform, bond: Bond, device: Device, accessory: PlatformAccessory) {
    Observer.set(this.on, async (value) => {
      const subtype = this.subType;
      let field = Device.LightField.Light;
      if (subtype === 'UpLight') {
        field = Device.LightField.UpLight;
      } else if (subtype === 'DownLight') {
        field = Device.LightField.DownLight;
      }

      await bond.api.setLight(device, field, value)
        .then(() => {
          platform.debug(accessory, `Set light power: ${value}`);
        })
        .catch((error: string) => {
          platform.error(accessory, `Error setting light power: ${error}`);
        });
    });
  }

  private observeLightBrightness(platform: BondPlatform, bond: Bond, device: Device, accessory: PlatformAccessory) {
    if (!this.brightness) {
      return;
    }

    Observer.set(this.brightness, async (value) => {
      if (value === 0) {
        // Value of 0 is the same as turning the light off. 
        // Ignore and return.
        return;
      }

      await bond.api.setBrightness(device, value)
        .then(() => {
          platform.debug(accessory, `Set light brightness: ${value}`);
        })
        .catch((error: string) => {
          platform.error(accessory, `Error setting light brightness: ${error}`);
        });
    });
  }
}

export class SwitchService {
  on: Characteristic
  subType: string

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory,
    name: string,
    subType: string) {
    // Check for service by subtype
    let service = accessory.getServiceById(platform.Service.Switch, subType);
    if (service === undefined) {
      service = accessory.addService(platform.Service.Switch, name, subType);
    }
    // Set the subtype if not defined
    if (service.subtype === undefined) {
      service.subtype = subType;
    }
    setDefaultConfiguredName(platform, accessory, service, name);
    this.on = service.getCharacteristic(platform.Characteristic.On);
    this.subType = subType;
  }
}

// ButtonService is a switch that resets itself after 500ms. This provides a 
// button like experience that isn't available in homebridge.
export class ButtonService {
  on: Characteristic
  subType: string

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory,
    name: string,
    subType: string) {
    // Check for service by subtype
    let service = accessory.getServiceById(platform.Service.Switch, subType);
    if (service === undefined) {
      service = accessory.addService(platform.Service.Switch, name, subType);
    }
    // Set the subtype if not defined
    if (service.subtype === undefined) {
      service.subtype = subType;
    }
    setDefaultConfiguredName(platform, accessory, service, name);

    this.on = service.getCharacteristic(platform.Characteristic.On);
    this.on.setValue(false);
    this.subType = subType;
  }
}

export class WindowCoveringService {
  currentPosition: Characteristic
  targetPosition: Characteristic
  positionState: Characteristic

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory) {
    let service = accessory.getService(platform.Service.WindowCovering);
    if (service === undefined) {
      service = accessory.addService(platform.Service.WindowCovering, accessory.displayName);
    }
    this.currentPosition = service.getCharacteristic(platform.Characteristic.CurrentPosition);
    this.targetPosition = service.getCharacteristic(platform.Characteristic.TargetPosition);
    this.positionState = service.getCharacteristic(platform.Characteristic.PositionState);
  }
}

export class FlameService {
  // Flame level used to turn on when the last known level is 0 / unknown.
  static defaultFlame = 50

  on: Characteristic
  flame?: Characteristic
  private flameWrites = new ImplicitPowerOn()

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory,
    name: string,
    subType?: string) {
    const device: Device = accessory.context.device;

    let service: Service | undefined;
    // If the device has a flame, treat it as a Lightbulb
    if (Device.FPhasFlame(device)) {
      service = accessory.getService(platform.Service.Lightbulb);
      if (subType) {
        service = accessory.getServiceById(platform.Service.Lightbulb, subType);
      }

      if (service === undefined) {
        service = accessory.addService(platform.Service.Lightbulb, name, subType);
      }

      const flame = service.getCharacteristic(platform.Characteristic.Brightness);
      this.flame = flame;
    } else {
      // Otherwise, treat it as a Switch
      service = accessory.getService(platform.Service.Switch);
      if (subType) {
        service = accessory.getServiceById(platform.Service.Switch, subType);
      }

      if (service === undefined) {
        service = accessory.addService(platform.Service.Switch, name, subType);
      }
    }
    setDefaultConfiguredName(platform, accessory, service, name);
    this.on = service.getCharacteristic(platform.Characteristic.On);
  }

  updateState(state: BondState) {
    if (state.power !== undefined) {
      this.on.updateValue(state.power === 1);
    }
    if (this.flame && state.flame !== undefined) {
      this.flame.updateValue(state.flame);
    }
  }

  observe(platform: BondPlatform, bond: Bond, accessory: PlatformAccessory) {
    const device: Device = accessory.context.device;
    this.observePower(platform, bond, device, accessory);
    this.observeFlame(platform, bond, device, accessory);
  }

  private observePower(platform: BondPlatform, bond: Bond, device: Device, accessory: PlatformAccessory) {
    Observer.set(this.on, async (value) => {
      // Prefer explicit TurnOn/TurnOff. TogglePower flips whatever the fireplace is
      // actually doing, so it inverts the controls once Bond's state drifts.
      let promise: Promise<void>;
      if (Device.hasOffOn(device)) {
        promise = bond.api.setPower(device, value);
      } else if (value === true && this.flame) {
        promise = this.turnOnWithFlame(bond, device);
      } else {
        promise = bond.api.togglePower(device);
      }

      await promise
        .then(() => {
          platform.debug(accessory, `Set flame power: ${value}`);
        })
        .catch((error: string) => {
          platform.error(accessory, `Error setting flame power: ${error}`);
        });
    });
  }

  private observeFlame(platform: BondPlatform, bond: Bond, device: Device, accessory: PlatformAccessory) {
    if (!this.flame) {
      return;
    }

    Observer.set(this.flame, async (value) => {
      if (value === 0) {
        // Value of 0 is the same as turning the flame off. 
        // Ignore and return.
        return;
      }

      this.flameWrites.markLevelWrite();
      await bond.api.setFlame(device, value)
        .then(() => {
          platform.debug(accessory, `Set flame brightness: ${value}`);
        })
        .catch((error: string) => {
          platform.error(accessory, `Error setting flame brightness: ${error}`);
        });
    });
  }

  // For toggle-only fireplaces, turn on with SetFlame instead of TogglePower.
  // SetFlame always powers the fireplace on, so it can't flip it back off.
  private async turnOnWithFlame(bond: Bond, device: Device): Promise<void> {
    if (await this.flameWrites.wasJustTurnedOn()) {
      return;
    }

    const lastFlame = Number(this.flame?.value ?? 0);
    const flame = lastFlame > 0 ? lastFlame : FlameService.defaultFlame;
    await bond.api.setFlame(device, flame);
  }
}
