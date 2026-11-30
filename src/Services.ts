import { Bond, BondState } from './interface/Bond';
import { BondPlatform } from './platform';
import { Device } from './interface/Device';
import { Characteristic, PlatformAccessory, Service } from 'homebridge';
import { Observer } from './Observer';

// iOS 16+ only shows a service's Name for the accessory's primary service;
// other services fall back to generic labels ("Switch", "Switch 2", ...)
// unless ConfiguredName is set. Only fill it in when empty so a name the user
// chose in the Home app (persisted in the accessory cache) is never overwritten.
export function setDefaultConfiguredName(platform: BondPlatform, service: Service, name: string) {
  const configuredName = platform.Characteristic.ConfiguredName;
  if (!service.testCharacteristic(configuredName)) {
    service.addOptionalCharacteristic(configuredName);
  }
  const characteristic = service.getCharacteristic(configuredName);
  if (!characteristic.value) {
    characteristic.updateValue(name);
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
    setDefaultConfiguredName(platform, service, name);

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
      let promise: Promise<void>;

      const subtype = this.subType;
      if (subtype === 'UpLight') {
        promise = bond.api.toggleUpLight(device);
      } else if (subtype === 'DownLight') {
        promise = bond.api.toggleDownLight(device);
      } else {
        promise = bond.api.toggleLight(device);
      }

      await promise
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
    setDefaultConfiguredName(platform, service, name);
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
    setDefaultConfiguredName(platform, service, name);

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
  // How long the power handler waits for a concurrent flame write from the same
  // HomeKit request, and how recent a flame write must be to count as "turned on".
  static flameSettleMs = 100
  static flameWriteWindowMs = 1000
  // Flame level used to turn on when the last known level is 0 / unknown.
  static defaultFlame = 50

  on: Characteristic
  flame?: Characteristic
  private lastFlameWriteAt = 0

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
    setDefaultConfiguredName(platform, service, name);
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

      this.lastFlameWriteAt = Date.now();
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
  // HomeKit often sends On + Brightness together (dragging the slider up from
  // off); HAP runs those handlers concurrently, so wait briefly and skip if a
  // flame write was just sent, since that already turned the fireplace on.
  private async turnOnWithFlame(bond: Bond, device: Device): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, FlameService.flameSettleMs));
    if (Date.now() - this.lastFlameWriteAt < FlameService.flameWriteWindowMs) {
      return;
    }

    const lastFlame = Number(this.flame?.value ?? 0);
    const flame = lastFlame > 0 ? lastFlame : FlameService.defaultFlame;
    await bond.api.setFlame(device, flame);
  }
}
