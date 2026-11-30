import { expect } from 'chai';
import 'mocha';
import sinon from 'sinon';
import { Action } from '../../src/enum/Action';
import { Bond } from '../../src/interface/Bond';
import { BondPlatform } from '../../src/platform';
import { DeviceType } from '../../src/enum/DeviceType';
import { FireplaceAccessory } from '../../src/accessories/FireplaceAccessory';
import { PlatformAccessory } from 'homebridge';
import { MockPlatformAccessory, MockCharacteristic, CharacteristicTokens, ServiceTokens } from '../helpers/hapStubs';
import { createMockPlatform, createMockBond } from '../helpers/platformStubs';
import { DeviceFactory } from '../factories/device';
import { FlameService, ImplicitPowerOn } from '../../src/Services';

function buildFireplace(actions: Action[], configOverrides?: Record<string, unknown>) {
  const device = DeviceFactory.createDevice({ type: DeviceType.Fireplace, actions });
  const platform = createMockPlatform(configOverrides);
  const accessory = new MockPlatformAccessory(device);
  const bond = createMockBond();
  const acc = new FireplaceAccessory(
    platform as unknown as BondPlatform,
    accessory as unknown as PlatformAccessory,
    bond as unknown as Bond,
  );
  return { acc, bond, platform, accessory, device };
}

describe('FireplaceAccessory', () => {
  afterEach(() => sinon.restore());

  // -------------------------------------------------------------------------
  // Service creation
  // -------------------------------------------------------------------------

  describe('service creation', () => {
    it('creates a Lightbulb service (with flame) when FPhasFlame', () => {
      const { accessory } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      // FlameService uses Lightbulb when FPhasFlame is true
      const svc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame');
      expect(svc).to.not.be.undefined;
    });

    it('creates a Switch service (no flame) when not FPhasFlame', () => {
      const { accessory } = buildFireplace([Action.TogglePower]);
      // FlameService uses Switch when device has no SetFlame action
      const svc = accessory.getServiceById(ServiceTokens.Switch, 'Flame');
      expect(svc).to.not.be.undefined;
    });

    it('does NOT create toggleStateService by default', () => {
      const { accessory } = buildFireplace([Action.TogglePower]);
      const svc = accessory.getServiceById(ServiceTokens.Switch, 'ToggleState');
      expect(svc).to.be.undefined;
    });

    it('creates toggleStateService when include_toggle_state is true', () => {
      const { accessory } = buildFireplace([Action.TogglePower], { include_toggle_state: true });
      const svc = accessory.getServiceById(ServiceTokens.Switch, 'ToggleState');
      expect(svc).to.not.be.undefined;
    });

    it('creates Flame Up/Down buttons when IncreaseFlame/DecreaseFlame exist without SetFlame', () => {
      const { accessory } = buildFireplace([Action.TurnOn, Action.TurnOff, Action.IncreaseFlame, Action.DecreaseFlame]);
      expect(accessory.getServiceById(ServiceTokens.Switch, 'IncreaseFlame')).to.not.be.undefined;
      expect(accessory.getServiceById(ServiceTokens.Switch, 'DecreaseFlame')).to.not.be.undefined;
    });

    it('gives each switch a ConfiguredName so HomeKit does not show "Switch 2"', () => {
      const { accessory } = buildFireplace([Action.TurnOn, Action.TurnOff, Action.IncreaseFlame, Action.DecreaseFlame]);
      const name = (subType: string) => (accessory.getServiceById(ServiceTokens.Switch, subType)!
        .getCharacteristic(CharacteristicTokens.ConfiguredName) as MockCharacteristic).value;
      expect(name('Flame')).to.equal(accessory.displayName);
      expect(name('IncreaseFlame')).to.equal('Flame Up');
      expect(name('DecreaseFlame')).to.equal('Flame Down');
    });

    it('keeps a ConfiguredName the user already set in the Home app', () => {
      const device = DeviceFactory.createDevice({
        type: DeviceType.Fireplace,
        actions: [Action.TogglePower, Action.IncreaseFlame, Action.DecreaseFlame],
      });
      const accessory = new MockPlatformAccessory(device);
      const cached = accessory.addService(ServiceTokens.Switch, 'Flame Up', 'IncreaseFlame');
      cached.getCharacteristic(CharacteristicTokens.ConfiguredName).updateValue('Bigger Fire');
      new FireplaceAccessory(
        createMockPlatform() as unknown as BondPlatform,
        accessory as unknown as PlatformAccessory,
        createMockBond() as unknown as Bond,
      );
      expect(cached.getCharacteristic(CharacteristicTokens.ConfiguredName).value).to.equal('Bigger Fire');
    });

    it('does NOT create Flame Up/Down buttons when SetFlame is available', () => {
      const { accessory } = buildFireplace([Action.TogglePower, Action.SetFlame, Action.IncreaseFlame, Action.DecreaseFlame]);
      expect(accessory.getServiceById(ServiceTokens.Switch, 'IncreaseFlame')).to.be.undefined;
      expect(accessory.getServiceById(ServiceTokens.Switch, 'DecreaseFlame')).to.be.undefined;
    });

    it('does not log an error for a TurnOn/TurnOff-only fireplace', () => {
      const { platform } = buildFireplace([Action.TurnOn, Action.TurnOff]);
      sinon.assert.notCalled(platform.error as sinon.SinonStub);
    });

    it('logs error when TogglePower action is missing', () => {
      const device = DeviceFactory.createDevice({ type: DeviceType.Fireplace, actions: [Action.Stop] });
      const platform = createMockPlatform();
      const accessory = new MockPlatformAccessory(device);
      const bond = createMockBond();
      new FireplaceAccessory(
        platform as unknown as BondPlatform,
        accessory as unknown as PlatformAccessory,
        bond as unknown as Bond,
      );
      sinon.assert.called(platform.error as sinon.SinonStub);
    });
  });

  // -------------------------------------------------------------------------
  // updateState
  // -------------------------------------------------------------------------

  describe('updateState()', () => {
    it('updates switch power when power value present', () => {
      const { acc, accessory } = buildFireplace([Action.TogglePower]);
      acc.updateState({ power: 1 });
      const svc = accessory.getServiceById(ServiceTokens.Switch, 'Flame');
      const on = svc!.getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      expect(on.value).to.equal(true);
    });

    it('updates lightbulb power when power value present', () => {
      const { acc, accessory } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      acc.updateState({ power: 0 });
      const svc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame');
      const on = svc!.getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      expect(on.value).to.equal(false);
    });

    it('updates flame brightness when flame value present', () => {
      const { acc, accessory } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      acc.updateState({ power: 1, flame: 60 });
      const svc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame');
      const brightness = svc!.getCharacteristic(CharacteristicTokens.Brightness) as MockCharacteristic;
      expect(brightness.value).to.equal(60);
    });

    it('updates flame brightness when flame value is 0', () => {
      const { acc, accessory } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      acc.updateState({ flame: 0 });
      const svc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame');
      const brightness = svc!.getCharacteristic(CharacteristicTokens.Brightness) as MockCharacteristic;
      expect(brightness.value).to.equal(0);
    });

    it('updates flame brightness to a different value', () => {
      const { acc, accessory } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      acc.updateState({ flame: 30 });
      const svc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame');
      const brightness = svc!.getCharacteristic(CharacteristicTokens.Brightness) as MockCharacteristic;
      expect(brightness.value).to.equal(30);
    });

    it('does not crash when flame absent from state', () => {
      const { acc } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      expect(() => acc.updateState({ power: 1 })).to.not.throw();
    });

    it('does not crash for switch-type fireplace with no flame', () => {
      const { acc } = buildFireplace([Action.TogglePower]);
      expect(() => acc.updateState({ power: 1 })).to.not.throw();
    });
  });

  // -------------------------------------------------------------------------
  // Observer callbacks
  // -------------------------------------------------------------------------

  describe('observer callbacks', () => {
    it('calls togglePower when fireplace power is toggled', async () => {
      const { accessory, bond, device } = buildFireplace([Action.TogglePower]);
      const switchSvc = accessory.getServiceById(ServiceTokens.Switch, 'Flame');
      const on = switchSvc!.getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      on.value = false;
      await on.simulateSet(true);
      sinon.assert.calledWith(bond.api.togglePower as sinon.SinonStub, device);
    });

    it('calls setPower with the requested value when TurnOn/TurnOff exist', async () => {
      const { accessory, bond, device } = buildFireplace([Action.TogglePower, Action.TurnOn, Action.TurnOff]);
      const on = accessory.getServiceById(ServiceTokens.Switch, 'Flame')!
        .getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      on.value = true;
      await on.simulateSet(false);
      sinon.assert.calledWith(bond.api.setPower as sinon.SinonStub, device, false);
      sinon.assert.notCalled(bond.api.togglePower as sinon.SinonStub);
    });

    it('calls setPower for a flame fireplace with TurnOn/TurnOff', async () => {
      const { accessory, bond, device } = buildFireplace([Action.SetFlame, Action.TurnOn, Action.TurnOff]);
      const on = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame')!
        .getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      on.value = false;
      await on.simulateSet(true);
      sinon.assert.calledWith(bond.api.setPower as sinon.SinonStub, device, true);
    });

    it('calls increaseFlame / decreaseFlame from the flame buttons', async () => {
      const { accessory, bond, device } = buildFireplace([Action.TogglePower, Action.IncreaseFlame, Action.DecreaseFlame]);
      const up = accessory.getServiceById(ServiceTokens.Switch, 'IncreaseFlame')!
        .getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      const down = accessory.getServiceById(ServiceTokens.Switch, 'DecreaseFlame')!
        .getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      up.value = false;
      down.value = false;
      await up.simulateSet(true);
      await down.simulateSet(true);
      sinon.assert.calledWith(bond.api.increaseFlame as sinon.SinonStub, device);
      sinon.assert.calledWith(bond.api.decreaseFlame as sinon.SinonStub, device);
    });

    describe('toggle-only fireplace with flame', () => {
      const originalSettle = ImplicitPowerOn.settleMs;
      beforeEach(() => {
        ImplicitPowerOn.settleMs = 0;
      });
      afterEach(() => {
        ImplicitPowerOn.settleMs = originalSettle;
      });

      function chars(accessory: MockPlatformAccessory) {
        const svc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame')!;
        return {
          on: svc.getCharacteristic(CharacteristicTokens.On) as MockCharacteristic,
          brightness: svc.getCharacteristic(CharacteristicTokens.Brightness) as MockCharacteristic,
        };
      }

      it('turns on with SetFlame at the last flame level instead of TogglePower', async () => {
        const { accessory, bond, device } = buildFireplace([Action.TogglePower, Action.SetFlame]);
        const { on, brightness } = chars(accessory);
        on.value = false;
        brightness.value = 30;
        await on.simulateSet(true);
        sinon.assert.calledOnceWithExactly(bond.api.setFlame as sinon.SinonStub, device, 30);
        sinon.assert.notCalled(bond.api.togglePower as sinon.SinonStub);
      });

      it('turns on with the default flame when the last level is 0', async () => {
        const { accessory, bond, device } = buildFireplace([Action.TogglePower, Action.SetFlame]);
        const { on, brightness } = chars(accessory);
        on.value = false;
        brightness.value = 0;
        await on.simulateSet(true);
        sinon.assert.calledOnceWithExactly(bond.api.setFlame as sinon.SinonStub, device, FlameService.defaultFlame);
      });

      it('does not toggle back off when On and Brightness arrive together', async () => {
        const { accessory, bond, device } = buildFireplace([Action.TogglePower, Action.SetFlame]);
        const { on, brightness } = chars(accessory);
        on.value = false;
        brightness.value = 50;
        // HAP runs both write handlers concurrently for a single request.
        await Promise.all([brightness.simulateSet(2), on.simulateSet(true)]);
        sinon.assert.calledOnceWithExactly(bond.api.setFlame as sinon.SinonStub, device, 2);
        sinon.assert.notCalled(bond.api.togglePower as sinon.SinonStub);
      });

      it('still uses TogglePower to turn off', async () => {
        const { accessory, bond, device } = buildFireplace([Action.TogglePower, Action.SetFlame]);
        const { on } = chars(accessory);
        on.value = true;
        await on.simulateSet(false);
        sinon.assert.calledWith(bond.api.togglePower as sinon.SinonStub, device);
        sinon.assert.notCalled(bond.api.setFlame as sinon.SinonStub);
      });
    });

    it('calls setFlame with value when flame level changes', async () => {
      const { accessory, bond, device } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      const lightSvc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame');
      const brightness = lightSvc!.getCharacteristic(CharacteristicTokens.Brightness) as MockCharacteristic;
      brightness.value = 0;
      await brightness.simulateSet(50);
      sinon.assert.calledWith(bond.api.setFlame as sinon.SinonStub, device, 50);
    });

    it('does NOT call setFlame when flame value is 0', async () => {
      const { accessory, bond } = buildFireplace([Action.TogglePower, Action.SetFlame]);
      const lightSvc = accessory.getServiceById(ServiceTokens.Lightbulb, 'Flame');
      const brightness = lightSvc!.getCharacteristic(CharacteristicTokens.Brightness) as MockCharacteristic;
      brightness.value = 50;
      await brightness.simulateSet(0);
      sinon.assert.notCalled(bond.api.setFlame as sinon.SinonStub);
    });

    it('calls toggleState for power when toggle button pressed', async () => {
      const { accessory, bond, device } = buildFireplace([Action.TogglePower], { include_toggle_state: true });
      const toggleSvc = accessory.getServiceById(ServiceTokens.Switch, 'ToggleState');
      const on = toggleSvc!.getCharacteristic(CharacteristicTokens.On) as MockCharacteristic;
      on.value = false;
      await on.simulateSet(true);
      sinon.assert.calledWith(bond.api.toggleState as sinon.SinonStub, device, 'power');
    });

    it('fetches initial state on construction', () => {
      const { bond, device } = buildFireplace([Action.TogglePower]);
      sinon.assert.calledWith(bond.api.getState as sinon.SinonStub, device.id);
    });
  });
});
