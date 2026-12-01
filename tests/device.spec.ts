import { expect } from 'chai';
import 'mocha';
import { Action } from '../src/enum/Action';
import { DeviceType } from '../src/enum/DeviceType';
import { Device } from '../src/interface/Device';
import { DeviceFactory } from './factories/device';

describe('displayName', () => {
  it('is correct', () => {
    const device = DeviceFactory.createDevice();
    expect(Device.displayName(device)).equal('location name');
  }); 
});

describe('isSupported', () => {
  it('ceiling fan', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.CeilingFan });
    expect(Device.isSupported(device)).equal(true);
  });
  
  it('shades', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.Shades });
    expect(Device.isSupported(device)).equal(true);
  });

  it('generic', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.Generic });
    expect(Device.isSupported(device)).equal(true);
  });

  it('fireplace', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.Fireplace });
    expect(Device.isSupported(device)).equal(true);
  });

  it('light', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.Light });
    expect(Device.isSupported(device)).equal(true);
  }); 
});

describe('HasDimmer', () => {
  it('has dimmer', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.StartDimmer] });
    expect(Device.HasDimmer(device)).equal(true);
  });
  
  it('does not have dimmer', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.HasDimmer(device)).equal(false);
  });
});

describe('HasSeparateDimmers', () => {
  it('has dimmer', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.StartIncreasingBrightness, Action.StartDecreasingBrightness] });
    expect(Device.HasSeparateDimmers(device)).equal(true);
  });
  
  it('does not have separate dimmers', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.HasSeparateDimmers(device)).equal(false);
  });
});

describe('CFhasLightbulb', () => {
  it('has lightbulb', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.ToggleLight] });
    expect(Device.CFhasLightbulb(device)).equal(true);
  });
  
  it('does not have lightbulb', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.CFhasLightbulb(device)).equal(false);
  });
});

describe('CFhasUpDownLight', () => {
  it('has up down light', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.ToggleUpLight, Action.ToggleDownLight] });
    expect(Device.CFhasUpDownLight(device)).equal(true);
  });
  
  it('does not have up down light', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.CFhasUpDownLight(device)).equal(false);
  });
});

describe('canSetSpeed', () => {
  it('can set speed', () => {
    const device = DeviceFactory.createDevice({ 
      actions: [Action.Stop, Action.SetSpeed],
      maxSpeed: 1,
    });
    expect(Device.canSetSpeed(device)).equal(true);
  });
  
  it('does not have set speed', () => {
    const device = DeviceFactory.createDevice({ 
      actions: [Action.Stop],
      maxSpeed: 1,
    });
    expect(Device.canSetSpeed(device)).equal(false);
  });

  it('does not have max speed', () => {
    const device = DeviceFactory.createDevice({ 
      actions: [Action.Stop, Action.SetSpeed],
    });
    expect(Device.canSetSpeed(device)).equal(false);
  });
});

describe('canIncreaseDecreaseSpeed', () => {
  it('can increase and decrease speed', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.IncreaseSpeed, Action.DecreaseSpeed] });
    expect(Device.canIncreaseDecreaseSpeed(device)).equal(true);
  });
  
  it('cannnot increase and decrease speed', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.canIncreaseDecreaseSpeed(device)).equal(false);
  });
});

describe('hasOffOn', () => {
  it('has off on', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.TurnOff, Action.TurnOn] });
    expect(Device.hasOffOn(device)).equal(true);
  });
  
  it('does not have off on', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.hasOffOn(device)).equal(false);
  });
});

describe('hasReverseSwitch', () => {
  it('has reverse switch', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.ToggleDirection] });
    expect(Device.hasReverseSwitch(device)).equal(true);
  });
  
  it('does not have reverse switch', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.hasReverseSwitch(device)).equal(false);
  });
});

describe('GXhasToggle', () => {
  it('has toggle', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.TogglePower] });
    expect(Device.GXhasToggle(device)).equal(true);
  });
  
  it('does not have toggle', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.GXhasToggle(device)).equal(false);
  });
});

describe('canControlLight', () => {
  it('accepts a toggle action', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.ToggleLight] });
    expect(Device.canControlLight(device, Device.LightField.Light)).equal(true);
  });

  it('accepts explicit on and off actions', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.TurnUpLightOn, Action.TurnUpLightOff] });
    expect(Device.canControlLight(device, Device.LightField.UpLight)).equal(true);
  });

  it('rejects only one explicit action without a toggle', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.TurnLightOff] });
    expect(Device.canControlLight(device, Device.LightField.Light)).equal(false);
  });
});

describe('lightPowerAction', () => {
  it('prefers TurnLightOn / TurnLightOff', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.ToggleLight, Action.TurnLightOn, Action.TurnLightOff] });
    expect(Device.lightPowerAction(device, Device.LightField.Light, true)).equal(Action.TurnLightOn);
    expect(Device.lightPowerAction(device, Device.LightField.Light, false)).equal(Action.TurnLightOff);
  });

  it('uses the explicit action for one direction and the toggle for the other', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.ToggleLight, Action.TurnLightOff] });
    expect(Device.lightPowerAction(device, Device.LightField.Light, true)).equal(Action.ToggleLight);
    expect(Device.lightPowerAction(device, Device.LightField.Light, false)).equal(Action.TurnLightOff);
  });

  it('maps down light actions', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.TurnDownLightOn, Action.TurnDownLightOff] });
    expect(Device.lightPowerAction(device, Device.LightField.DownLight, true)).equal(Action.TurnDownLightOn);
  });
});

describe('FPhasToggle', () => {
  it('has toggle', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.TogglePower] });
    expect(Device.FPhasToggle(device)).equal(true);
  });
  
  it('does not have toggle', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.FPhasToggle(device)).equal(false);
  });
});

describe('FPhasFlame', () => {
  it('has flame and toggle power', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.SetFlame, Action.TogglePower] });
    expect(Device.FPhasFlame(device)).equal(true);
  });
  
  it('does not have flame and toggle power', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.TogglePower] });
    expect(Device.FPhasFlame(device)).equal(false);
  });

  it('has flame with TurnOn/TurnOff instead of TogglePower', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.SetFlame, Action.TurnOn, Action.TurnOff] });
    expect(Device.FPhasFlame(device)).equal(true);
  });
});

describe('FPhasPower', () => {
  it('has TogglePower', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.TogglePower] });
    expect(Device.FPhasPower(device)).equal(true);
  });

  it('has TurnOn and TurnOff', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.TurnOn, Action.TurnOff] });
    expect(Device.FPhasPower(device)).equal(true);
  });

  it('does not have power with only TurnOn', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.TurnOn] });
    expect(Device.FPhasPower(device)).equal(false);
  });
});

describe('FPcanIncreaseDecreaseFlame', () => {
  it('has IncreaseFlame and DecreaseFlame', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.IncreaseFlame, Action.DecreaseFlame] });
    expect(Device.FPcanIncreaseDecreaseFlame(device)).equal(true);
  });

  it('does not have both', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.IncreaseFlame] });
    expect(Device.FPcanIncreaseDecreaseFlame(device)).equal(false);
  });
});

describe('MShasToggle', () => {
  it('has toggle', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.ToggleOpen] });
    expect(Device.MShasToggle(device)).equal(true);
  });
  
  it('does not have toggle', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.MShasToggle(device)).equal(false);
  });
});

describe('MShasPreset', () => {
  it('has preset', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.Preset] });
    expect(Device.MShasPreset(device)).equal(true);
  });
  
  it('does not have preset', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.MShasPreset(device)).equal(false);
  });
});

describe('MShasOpen', () => {
  it('has open', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Open, Action.Close] });
    expect(Device.MShasOpen(device)).equal(true);
  });

  it('does not have open', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.ToggleOpen] });
    expect(Device.MShasOpen(device)).equal(false);
  });
});

describe('MShasClose', () => {
  it('has close', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Open, Action.Close] });
    expect(Device.MShasClose(device)).equal(true);
  });

  it('does not have close', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.ToggleOpen] });
    expect(Device.MShasClose(device)).equal(false);
  });
});

describe('MShasStop', () => {
  it('has stop (Hold)', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Open, Action.Close, Action.Hold] });
    expect(Device.MShasStop(device)).equal(true);
  });

  it('does not have stop', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Open, Action.Close] });
    expect(Device.MShasStop(device)).equal(false);
  });
});

describe('LThasLightbulb', () => {
  it('has lightbulb', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.ToggleLight] });
    expect(Device.LThasLightbulb(device)).equal(true);
  });
  
  it('does not have lightbulb', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.LThasLightbulb(device)).equal(false);
  });
});

describe('LThasBrightness', () => {
  it('has brightness', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.SetBrightness, Action.TurnLightOff] });
    expect(Device.LThasBrightness(device)).equal(true);
  });
  
  it('does not have brightness', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.LThasBrightness(device)).equal(false);
  });
});

describe('fanSpeeds', () => {
  context('has commands', () => {
    it('returns correct values', () => {
      const device = DeviceFactory.createFanWithSpeeds([1,2,3]);
      expect(Device.fanSpeeds(device)).to.deep.equal([1,2,3]);
    });

    it('returns correct values', () => {
      const device = DeviceFactory.createFanWithSpeeds([1,2,4]);
      expect(Device.fanSpeeds(device)).to.deep.equal([1,2,4]);
    });

    it('sorts commands provided out of order', () => {
      const device = DeviceFactory.createFanWithSpeeds([3,1,2]);
      expect(Device.fanSpeeds(device)).to.deep.equal([1,2,3]);
    });

    it('sorts commands with double-digit speeds correctly (not lexicographic)', () => {
      const device = DeviceFactory.createFanWithSpeeds([1,2,10,3]);
      expect(Device.fanSpeeds(device)).to.deep.equal([1,2,3,10]);
    });
  });

  context('does not have commands', () => {
    context('has max speed', () => {
      it('returns correct values', () => {
        const device = DeviceFactory.createDevice({maxSpeed: 6});
        expect(Device.fanSpeeds(device)).to.deep.equal([1,2,3,4,5,6]);
      });
    });

    context('does not have max speed', () => {
      it('returns empty array', () => {
        const device = DeviceFactory.createDevice();
        expect(Device.fanSpeeds(device)).to.deep.equal([]);
      });
    });
  });
});

describe('MShasPosition', () => {
  it('has position', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop, Action.SetPosition] });
    expect(Device.MShasPosition(device)).equal(true);
  });
  
  it('does not have position', () => {
    const device = DeviceFactory.createDevice({ actions: [Action.Stop] });
    expect(Device.MShasPosition(device)).equal(false);
  });
});

describe('MSisAwning', () => {
  it('is awning when subtype is AWNING', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.Shades, subtype: 'AWNING' });
    expect(Device.MSisAwning(device)).equal(true);
  });
  
  it('is not awning when subtype is different', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.Shades, subtype: 'ROLLER' });
    expect(Device.MSisAwning(device)).equal(false);
  });
  
  it('is not awning when subtype is undefined', () => {
    const device = DeviceFactory.createDevice({ type: DeviceType.Shades });
    expect(Device.MSisAwning(device)).equal(false);
  });
});