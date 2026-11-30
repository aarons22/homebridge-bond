import { Bond, BondState } from '../interface/Bond';
import { BondAccessory } from '../platformAccessory';
import { BondPlatform } from '../platform';
import { Device } from '../interface/Device';
import { Observer } from '../Observer';
import { PlatformAccessory } from 'homebridge';
import { ButtonService, FlameService } from '../Services';

export class FireplaceAccessory implements BondAccessory {
  platform: BondPlatform
  accessory: PlatformAccessory
  flameService: FlameService
  toggleStateService?: ButtonService
  increaseFlameService?: ButtonService
  decreaseFlameService?: ButtonService

  constructor(
    platform: BondPlatform,
    accessory: PlatformAccessory,
    bond: Bond) {
    this.platform = platform;
    this.accessory = accessory;
    const device: Device = accessory.context.device;
    this.flameService = new FlameService(platform, accessory, accessory.displayName, 'Flame');
    if (platform.config.include_toggle_state) {
      this.toggleStateService = new ButtonService(platform, accessory, 'Toggle State', 'ToggleState');
    } else {
      this.removeService('Toggle State');
    }

    // Fireplaces without a settable flame level can still step the flame up/down.
    if (!Device.FPhasFlame(device) && Device.FPcanIncreaseDecreaseFlame(device)) {
      this.increaseFlameService = new ButtonService(platform, accessory, `${accessory.displayName} Flame Up`, 'IncreaseFlame');
      this.decreaseFlameService = new ButtonService(platform, accessory, `${accessory.displayName} Flame Down`, 'DecreaseFlame');
    } else {
      this.removeServiceById('IncreaseFlame');
      this.removeServiceById('DecreaseFlame');
    }

    this.observe(bond);
  }

  updateState(state: BondState) {
    this.flameService.updateState(state);
  }

  private observe(bond: Bond): void {
    const device: Device = this.accessory.context.device;
    if (Device.FPhasPower(device)) {
      this.flameService.observe(this.platform, bond, this.accessory);
    } else {
      this.platform.error(this.accessory, 'FireplaceAccessory requires TogglePower or TurnOn/TurnOff actions.');
    }
    this.observeToggle(bond);
    this.observeFlameButton(this.increaseFlameService, 'Increased', () => bond.api.increaseFlame(device));
    this.observeFlameButton(this.decreaseFlameService, 'Decreased', () => bond.api.decreaseFlame(device));

    // Set initial state
    bond.api.getState(device.id).then(state => {
      this.updateState(state);
    });
  }

  private observeFlameButton(service: ButtonService | undefined, verb: string, send: () => Promise<void>) {
    if (!service) {
      return;
    }

    Observer.set(service.on, async (_) => {
      await send()
        .then(() => {
          this.platform.debug(this.accessory, `${verb} flame`);
        })
        .catch((error: string) => {
          this.platform.error(this.accessory, `Error changing flame: ${error}`);
        });
    }, { resetToFalse: true });
  }

  private observeToggle(bond: Bond) {
    if (!this.toggleStateService) {
      return;
    }
    const device: Device = this.accessory.context.device;

    Observer.set(this.toggleStateService.on, async (_) => {
      await bond.api.toggleState(device, 'power')
        .then(() => {
          this.platform.debug(this.accessory, `${device.name} power state toggled`);
        })
        .catch((error: string) => {
          this.platform.error(this.accessory, `Error toggling power state: ${error}`);
        });
    }, { resetToFalse: true });
  }

  private removeService(serviceName: string) {
    const service = this.accessory.getService(serviceName);
    if (service) {
      this.accessory.removeService(service);
    }
  }

  private removeServiceById(subType: string) {
    const service = this.accessory.getServiceById(this.platform.Service.Switch, subType);
    if (service) {
      this.accessory.removeService(service);
    }
  }
}
