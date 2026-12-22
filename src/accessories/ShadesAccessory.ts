import { Bond, BondState } from '../interface/Bond';
import { BondAccessory } from '../platformAccessory';
import { BondPlatform } from '../platform';
import { Device } from '../interface/Device';
import { Observer } from '../Observer';
import { PlatformAccessory } from 'homebridge';
import { ButtonService, WindowCoveringService } from '../Services';
import { Action } from '../enum/Action';

// HomeKit position used to show a shade sitting at its preset ("My") position.
const PRESET_POSITION = 50;

export class ShadesAccessory implements BondAccessory  {
  // The Home app streams in-between values while the slider is dragged. Wait this long
  // after the last one before sending Preset, so a drag sends at most one command
  // (on Somfy, "My" while the shade is moving means stop).
  static presetSettleMs = 1500

  platform: BondPlatform
  accessory: PlatformAccessory
  // Slider mode (default)
  windowCoveringService?: WindowCoveringService
  // Switch mode (include_shade_switches)
  openService?: ButtonService
  closeService?: ButtonService
  stopService?: ButtonService
  // Optional extras (available in both modes)
  presetService?: ButtonService
  toggleStateService?: ButtonService
  private pendingPreset?: ReturnType<typeof setTimeout>

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory,
    bond: Bond) {
    this.platform = platform;
    this.accessory = accessory;
    const device: Device = accessory.context.device;

    // When enabled, expose each shade as discrete Open / Close / Stop buttons
    // instead of a single position slider. See `include_shade_switches` in config.
    if (platform.config.include_shade_switches === true) {
      // Drop the slider if it was created under a previous config so we don't
      // leave a stale WindowCovering tile behind on the accessory.
      const windowCovering = accessory.getService(platform.Service.WindowCovering);
      if (windowCovering) {
        accessory.removeService(windowCovering);
      }
      this.setupSwitches(device);
    } else {
      // Drop any switches left over from a previous config.
      this.removeSwitch('ShadeOpen');
      this.removeSwitch('ShadeClose');
      this.removeSwitch('ShadeStop');
      this.windowCoveringService = new WindowCoveringService(platform, accessory);
    }

    if (platform.config.include_toggle_state) {
      this.toggleStateService = new ButtonService(platform, accessory, 'Toggle State', 'ToggleState');
    } else {
      this.removeService('Toggle State');
    }

    if (Device.MShasPreset(device)) {
      this.presetService = new ButtonService(platform, accessory, 'Preset', 'Preset');
    }

    this.observe(bond);
  }

  updateState(state: BondState) {
    if (this.windowCoveringService) {
      // If position is available, use it, otherwise fall back to open state
      if (state.position !== undefined) {
        const device: Device = this.accessory.context.device;
        // Determine if we should invert position values based on device subtype
        // Awnings use 0=closed, 100=open (same as HomeKit), so no inversion needed
        // Other shades use 0=open, 100=closed (opposite of HomeKit), so inversion is needed
        const shouldInvert = !Device.MSisAwning(device);
        const homekitPosition = shouldInvert ? 100 - state.position : state.position;
        this.setPositions(homekitPosition);
      } else {
        // After a preset (or a Somfy "My", which also stops the shade), Bond only knows
        // the shade isn't closed and reports open=1. Keep showing the preset position so
        // HomeKit can still send both Open and Close (#200, #262).
        if (state.open === 0) {
          this.atPreset = false;
        }
        const position = this.atPreset ? PRESET_POSITION : (state.open === 1 ? 100 : 0);
        this.setPositions(position);
      }
    }
    // Switch mode buttons are stateless (they reset themselves), so there's
    // nothing to update here.
  }

  // Persisted in the accessory context so it survives a Homebridge restart.
  private get atPreset(): boolean {
    return this.accessory.context.shadeAtPreset === true;
  }

  private set atPreset(value: boolean) {
    this.accessory.context.shadeAtPreset = value;
  }

  // No-op in switch mode, where there is no slider to update.
  private setPositions(position: number) {
    this.windowCoveringService?.currentPosition.updateValue(position);
    this.windowCoveringService?.targetPosition.updateValue(position);
  }

  private observe(bond: Bond): void {
    const device: Device = this.accessory.context.device;

    this.observeWindowCovering(bond, device);
    this.observeSwitches(bond, device);
    this.observePreset(bond, device);
    this.observeToggleState(bond, device);
  }

  // Switch mode: one stateless button per action, controlled individually.
  // Buttons are only added for the actions the shade actually reports.
  private setupSwitches(device: Device): void {
    if (Device.MShasOpen(device)) {
      this.openService = new ButtonService(this.platform, this.accessory, 'Open', 'ShadeOpen');
    } else {
      this.removeSwitch('ShadeOpen');
      this.platform.error(this.accessory, 'Shade does not support the Open action; Open button not added.');
    }

    if (Device.MShasClose(device)) {
      this.closeService = new ButtonService(this.platform, this.accessory, 'Close', 'ShadeClose');
    } else {
      this.removeSwitch('ShadeClose');
      this.platform.error(this.accessory, 'Shade does not support the Close action; Close button not added.');
    }

    // Bond names the shade "stop" action `Hold`.
    if (Device.MShasStop(device)) {
      this.stopService = new ButtonService(this.platform, this.accessory, 'Stop', 'ShadeStop');
    } else {
      this.removeSwitch('ShadeStop');
    }
  }

  private observeSwitches(bond: Bond, device: Device) {
    if (this.openService) {
      Observer.set(this.openService.on, async () => {
        this.cancelPendingPreset();
        this.atPreset = false;
        await bond.api.open(device)
          .then(() => {
            this.platform.debug(this.accessory, `${device.name}: Opening shade`);
          })
          .catch((error: string) => {
            this.platform.error(this.accessory, `Error opening shade: ${error}`);
          });
      }, { resetToFalse: true });
    }

    if (this.closeService) {
      Observer.set(this.closeService.on, async () => {
        this.cancelPendingPreset();
        this.atPreset = false;
        await bond.api.close(device)
          .then(() => {
            this.platform.debug(this.accessory, `${device.name}: Closing shade`);
          })
          .catch((error: string) => {
            this.platform.error(this.accessory, `Error closing shade: ${error}`);
          });
      }, { resetToFalse: true });
    }

    if (this.stopService) {
      Observer.set(this.stopService.on, async () => {
        this.cancelPendingPreset();
        await bond.api.hold(device)
          .then(() => {
            this.platform.debug(this.accessory, `${device.name}: Stopping shade`);
          })
          .catch((error: string) => {
            this.platform.error(this.accessory, `Error stopping shade: ${error}`);
          });
      }, { resetToFalse: true });
    }
  }

  private observeWindowCovering(bond: Bond, device: Device) {
    const windowCovering = this.windowCoveringService;
    if (!windowCovering) {
      return;
    }

    if (!Device.MScanOpenClose(device)) {
      this.platform.error(this.accessory, 'ShadesAccessory requires ToggleOpen or Open/Close actions.');
      return;
    }

    // Set initial state
    bond.api.getState(device.id).then(state => {
      this.updateState(state);
    });

    const props = {
      minValue: 0,
      maxValue: 100,
      // Preset shades get a continuous slider: the Home app only snaps to 0/100 for any
      // larger step, and any partial position is sent as Preset.
      minStep: Device.MShasPosition(device) || Device.MSusesPresetPosition(device) ? 1 : 100,
    };
    windowCovering.targetPosition.setProps(props);

    Observer.set(windowCovering.targetPosition, async (value) => {
      if (Device.MShasPosition(device)) {
        // Determine if we should invert position values based on device subtype
        // Awnings use 0=closed, 100=open (same as HomeKit), so no inversion needed
        // Other shades use 0=open, 100=closed (opposite of HomeKit), so inversion is needed
        const shouldInvert = !Device.MSisAwning(device);
        const bondPosition = shouldInvert ? 100 - (value as number) : (value as number);
        await bond.api.setPosition(device, bondPosition)
          .then(() => {
            this.platform.debug(this.accessory, `Set position: ${bondPosition} (HomeKit: ${value})`);
          })
          .catch((error: string) => {
            this.platform.error(this.accessory, `Error setting position: ${error}`);
          });
      } else {
        await this.moveWithoutPosition(bond, device, value as number);
      }
    });
  }

  // Shades without SetPosition: 0 = Close, 100 = Open, and (when the shade has a
  // preset) anything in between = Preset, shown as 50%. Such a shade can't stop at an
  // arbitrary point, so "partly open" means its preset ("My") position.
  private async moveWithoutPosition(bond: Bond, device: Device, value: number) {
    this.cancelPendingPreset();

    if (value > 0 && value < 100 && Device.MSusesPresetPosition(device)) {
      this.pendingPreset = setTimeout(() => {
        this.pendingPreset = undefined;
        this.sendPreset(bond, device);
      }, ShadesAccessory.presetSettleMs);
      return;
    }

    let promise: Promise<void>;
    let description: string;
    if (Device.MShasOpenClose(device)) {
      // Prefer discrete Open/Close: ToggleOpen goes by Bond's tracked state, which is
      // wrong after a preset/stop, so it can move the shade the opposite way.
      promise = value === 100 ? bond.api.open(device) : bond.api.close(device);
      description = value === 100 ? 'Opened' : 'Closed';
    } else {
      // Toggle-only shades have no discrete Open/Close signals.
      promise = bond.api.toggleOpen(device);
      description = `Toggled open: ${value}`;
    }

    // Set before sending: Bond's push update can arrive before the HTTP response.
    this.atPreset = false;
    await promise
      .then(() => {
        // Bond doesn't push an update when its state doesn't change (e.g. Open while
        // it already believes the shade is open), so settle HomeKit here.
        this.setPositions(value);
        this.platform.debug(this.accessory, description);
      })
      .catch((error: string) => {
        this.platform.error(this.accessory, `Error moving shade: ${error}`);
      });
  }

  private cancelPendingPreset() {
    if (this.pendingPreset) {
      clearTimeout(this.pendingPreset);
      this.pendingPreset = undefined;
    }
  }

  private async sendPreset(bond: Bond, device: Device) {
    // Already there: sending "My" again would stop a Somfy shade if it's still moving.
    if (this.atPreset) {
      this.setPositions(PRESET_POSITION);
      return;
    }

    this.atPreset = true;
    await bond.api.preset(device)
      .then(() => {
        this.setPositions(PRESET_POSITION);
        this.platform.debug(this.accessory, 'Executed shade preset');
      })
      .catch((error: string) => {
        this.platform.error(this.accessory, `Error executing preset: ${error}`);
      });
  }

  private observePreset(bond: Bond, device: Device) {
    if (!this.presetService) {
      return;
    }

    Observer.set(this.presetService.on, async () => {
      this.cancelPendingPreset();
      if (Device.MSusesPresetPosition(device)) {
        this.atPreset = true;
      }
      await bond.api.preset(device)
        .then(() => {
          if (Device.MSusesPresetPosition(device)) {
            this.setPositions(PRESET_POSITION);
          }
          this.platform.debug(this.accessory, 'Executed shade preset');
        })
        .catch((error: string) => {
          this.platform.error(this.accessory, `Error executing preset: ${error}`);
        });
    }, { resetToFalse: true });
  }

  private observeToggleState(bond: Bond, device: Device) {
    if (!this.toggleStateService) {
      return;
    }

    Observer.set(this.toggleStateService.on, async () => {
      this.atPreset = false;
      await bond.api.toggleState(device, 'open')
        .then(() => {
          this.platform.debug(this.accessory, `${device.name} open state toggled`);
        })
        .catch((error: string) => {
          this.platform.error(this.accessory, `Error toggling open state: ${error}`);
        });
    }, { resetToFalse: true });
  }

  private removeService(serviceName: string) {
    const service = this.accessory.getService(serviceName);
    if (service) {
      this.accessory.removeService(service);
    }
  }

  private removeSwitch(subType: string) {
    const service = this.accessory.getServiceById(this.platform.Service.Switch, subType);
    if (service) {
      this.accessory.removeService(service);
    }
  }
}
