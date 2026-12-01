import { expect } from 'chai';
import 'mocha';
import http from 'http';
import {
  BondSimulatorServer,
  BpupPacket,
  DEFAULT_BOND_ID,
  DEFAULT_DEVICE_LOCATION,
  DEFAULT_TOKEN,
  SIM_BASIC_FIREPLACE_ID,
  SIM_BASIC_FAN_ID,
  SIM_BRIGHTNESS_BUTTON_FAN_ID,
  SIM_DIMMER_FAN_ID,
  SIM_DIMMABLE_LIGHT_ID,
  SIM_DIRECTION_FAN_ID,
  SIM_FLAME_BUTTON_FIREPLACE_ID,
  SIM_FLAME_FIREPLACE_ID,
  SIM_GENERIC_ID,
  SIM_ON_OFF_LIGHT_FAN_ID,
  SIM_ON_OFF_LIGHT_ID,
  SIM_ON_OFF_UP_DOWN_LIGHT_FAN_ID,
  SIM_ON_OFF_FLAME_FIREPLACE_ID,
  SIM_LIGHT_ID,
  SIM_LIGHT_FAN_ID,
  SIM_SOMFY_SHADE_ID,
  SIM_AWNING_SHADE_ID,
  SIM_POSITION_SHADE_ID,
  SIM_SET_BRIGHTNESS_ONLY_LIGHT_ID,
  SIM_SPEED_BUTTON_FAN_ID,
  SIM_TOGGLE_SHADE_ID,
  SIM_TURN_LIGHT_OFF_ONLY_LIGHT_ID,
  SIM_UP_DOWN_DIMMER_FAN_ID,
  SIM_UP_DOWN_LIGHT_FAN_ID,
  getServerPort,
} from '../tools/bond-simulator/server';

interface TestResponse {
  statusCode: number;
  body: any;
}

function request(port: number, method: string, path: string, body?: unknown, token?: string): Promise<TestResponse> {
  const payload = body === undefined ? undefined : JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      path,
      method,
      headers: {
        ...(token ? { 'BOND-Token': token } : {}),
        ...(payload ? {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        } : {}),
      },
    }, response => {
      const chunks: Buffer[] = [];
      response.on('data', chunk => chunks.push(Buffer.from(chunk)));
      response.on('end', () => {
        const raw = Buffer.concat(chunks).toString();
        resolve({
          statusCode: response.statusCode ?? 0,
          body: raw ? JSON.parse(raw) : undefined,
        });
      });
    });

    req.on('error', reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

describe('Bond simulator', () => {
  let simulator: BondSimulatorServer;
  let server: http.Server;
  let port: number;
  let bpupPackets: BpupPacket[];

  beforeEach(async () => {
    bpupPackets = [];
    simulator = new BondSimulatorServer({
      broadcaster: {
        broadcast: packet => bpupPackets.push(packet),
      },
    });
    server = await simulator.listen(0);
    port = getServerPort(server);
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close(error => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  });

  it('returns version information with the simulator Bond ID', async () => {
    const response = await request(port, 'GET', '/v2/sys/version');

    expect(response.statusCode).to.equal(200);
    expect(response.body.bondid).to.equal(DEFAULT_BOND_ID);
    expect(response.body.api).to.equal(2);
  });

  it('returns a Bond-style device list and light details', async () => {
    const list = await request(port, 'GET', '/v2/devices', undefined, DEFAULT_TOKEN);
    const simpleLight = await request(port, 'GET', `/v2/devices/${SIM_LIGHT_ID}`, undefined, DEFAULT_TOKEN);
    const dimmableLight = await request(port, 'GET', `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}`, undefined, DEFAULT_TOKEN);
    const setBrightnessOnly = await request(port, 'GET', `/v2/devices/${SIM_SET_BRIGHTNESS_ONLY_LIGHT_ID}`, undefined, DEFAULT_TOKEN);
    const turnLightOffOnly = await request(port, 'GET', `/v2/devices/${SIM_TURN_LIGHT_OFF_ONLY_LIGHT_ID}`, undefined, DEFAULT_TOKEN);

    expect(list.statusCode).to.equal(200);
    expect(list.body).to.have.property(SIM_LIGHT_ID);
    expect(list.body).to.have.property(SIM_DIMMABLE_LIGHT_ID);
    expect(list.body).to.have.property(SIM_SET_BRIGHTNESS_ONLY_LIGHT_ID);
    expect(list.body).to.have.property(SIM_TURN_LIGHT_OFF_ONLY_LIGHT_ID);
    expect(simpleLight.statusCode).to.equal(200);
    expect(simpleLight.body).to.deep.include({
      name: 'Toggle Light',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'LT',
    });
    expect(simpleLight.body.actions).to.deep.equal(['ToggleLight']);
    expect(dimmableLight.statusCode).to.equal(200);
    expect(dimmableLight.body).to.deep.include({
      name: 'Dimmable Light',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'LT',
    });
    expect(dimmableLight.body.actions).to.deep.equal(['ToggleLight', 'SetBrightness', 'TurnLightOff']);
    expect(setBrightnessOnly.body.actions).to.deep.equal(['ToggleLight', 'SetBrightness']);
    expect(turnLightOffOnly.body.actions).to.deep.equal(['ToggleLight', 'TurnLightOff']);
  });

  it('returns the fan permutation catalog with expected capability shapes', async () => {
    const list = await request(port, 'GET', '/v2/devices', undefined, DEFAULT_TOKEN);
    const basicFan = await request(port, 'GET', `/v2/devices/${SIM_BASIC_FAN_ID}`, undefined, DEFAULT_TOKEN);
    const speedButtonFan = await request(port, 'GET', `/v2/devices/${SIM_SPEED_BUTTON_FAN_ID}`, undefined, DEFAULT_TOKEN);
    const upDownDimmerFan = await request(port, 'GET', `/v2/devices/${SIM_UP_DOWN_DIMMER_FAN_ID}`, undefined, DEFAULT_TOKEN);
    const brightnessButtonFan = await request(port, 'GET', `/v2/devices/${SIM_BRIGHTNESS_BUTTON_FAN_ID}`, undefined, DEFAULT_TOKEN);

    expect(list.body).to.include.keys(
      SIM_BASIC_FAN_ID,
      SIM_DIRECTION_FAN_ID,
      SIM_SPEED_BUTTON_FAN_ID,
      SIM_LIGHT_FAN_ID,
      SIM_UP_DOWN_LIGHT_FAN_ID,
      SIM_DIMMER_FAN_ID,
      SIM_UP_DOWN_DIMMER_FAN_ID,
      SIM_BRIGHTNESS_BUTTON_FAN_ID,
    );
    expect(basicFan.body).to.deep.include({
      name: 'Basic Fan',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'CF',
    });
    expect(basicFan.body.actions).to.deep.equal(['TurnOn', 'TurnOff', 'SetSpeed']);
    expect(speedButtonFan.body.actions).to.deep.equal(['TurnOn', 'TurnOff', 'IncreaseSpeed', 'DecreaseSpeed']);
    expect(upDownDimmerFan.body.actions).to.include.members(['ToggleUpLight', 'ToggleDownLight', 'StartDimmer']);
    expect(brightnessButtonFan.body.actions).to.include.members(['StartIncreasingBrightness', 'StartDecreasingBrightness']);
  });

  it('returns the shade permutation catalog with expected capability shapes', async () => {
    const list = await request(port, 'GET', '/v2/devices', undefined, DEFAULT_TOKEN);
    const toggleShade = await request(port, 'GET', `/v2/devices/${SIM_TOGGLE_SHADE_ID}`, undefined, DEFAULT_TOKEN);
    const positionShade = await request(port, 'GET', `/v2/devices/${SIM_POSITION_SHADE_ID}`, undefined, DEFAULT_TOKEN);
    const awningShade = await request(port, 'GET', `/v2/devices/${SIM_AWNING_SHADE_ID}`, undefined, DEFAULT_TOKEN);

    expect(list.body).to.include.keys(
      SIM_TOGGLE_SHADE_ID,
      SIM_POSITION_SHADE_ID,
      SIM_AWNING_SHADE_ID,
    );
    expect(toggleShade.body).to.deep.include({
      name: 'Toggle Shade',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'MS',
    });
    expect(toggleShade.body.actions).to.deep.equal(['ToggleOpen']);
    expect(positionShade.body.actions).to.deep.equal(['ToggleOpen', 'SetPosition']);
    expect(awningShade.body).to.deep.include({
      name: 'Awning Shade With Preset',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'MS',
      subtype: 'AWNING',
    });
    expect(awningShade.body.actions).to.deep.equal(['ToggleOpen', 'SetPosition', 'Preset']);
  });

  it('returns the fireplace permutation catalog with expected capability shapes', async () => {
    const list = await request(port, 'GET', '/v2/devices', undefined, DEFAULT_TOKEN);
    const basicFireplace = await request(port, 'GET', `/v2/devices/${SIM_BASIC_FIREPLACE_ID}`, undefined, DEFAULT_TOKEN);
    const flameFireplace = await request(port, 'GET', `/v2/devices/${SIM_FLAME_FIREPLACE_ID}`, undefined, DEFAULT_TOKEN);

    expect(list.body).to.include.keys(
      SIM_BASIC_FIREPLACE_ID,
      SIM_FLAME_FIREPLACE_ID,
    );
    expect(basicFireplace.body).to.deep.include({
      name: 'Basic Fireplace',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'FP',
    });
    expect(basicFireplace.body.actions).to.deep.equal(['TogglePower']);
    expect(flameFireplace.body).to.deep.include({
      name: 'Flame Fireplace',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'FP',
    });
    expect(flameFireplace.body.actions).to.deep.equal(['TogglePower', 'SetFlame']);

    const onOffFireplace = await request(port, 'GET', `/v2/devices/${SIM_ON_OFF_FLAME_FIREPLACE_ID}`, undefined, DEFAULT_TOKEN);
    const flameButtonFireplace = await request(port, 'GET', `/v2/devices/${SIM_FLAME_BUTTON_FIREPLACE_ID}`, undefined, DEFAULT_TOKEN);
    expect(list.body).to.include.keys(SIM_ON_OFF_FLAME_FIREPLACE_ID, SIM_FLAME_BUTTON_FIREPLACE_ID);
    expect(onOffFireplace.body.actions).to.deep.equal(['TurnOn', 'TurnOff', 'SetFlame']);
    expect(flameButtonFireplace.body.actions).to.deep.equal(['TogglePower', 'TurnOn', 'TurnOff', 'IncreaseFlame', 'DecreaseFlame']);
  });

  it('returns the generic device catalog with expected capability shapes', async () => {
    const list = await request(port, 'GET', '/v2/devices', undefined, DEFAULT_TOKEN);
    const generic = await request(port, 'GET', `/v2/devices/${SIM_GENERIC_ID}`, undefined, DEFAULT_TOKEN);

    expect(list.body).to.include.keys(SIM_GENERIC_ID);
    expect(generic.body).to.deep.include({
      name: 'Generic Toggle',
      location: DEFAULT_DEVICE_LOCATION,
      type: 'GX',
    });
    expect(generic.body.actions).to.deep.equal(['TogglePower']);
  });

  it('rejects protected endpoints without the simulator token', async () => {
    const missing = await request(port, 'GET', '/v2/devices');
    const invalid = await request(port, 'GET', '/v2/devices', undefined, 'wrong-token');

    expect(missing.statusCode).to.equal(401);
    expect(invalid.statusCode).to.equal(401);
  });

  it('toggles the light through the ToggleLight action', async () => {
    const action = await request(port, 'PUT', `/v2/devices/${SIM_LIGHT_ID}/actions/ToggleLight`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_LIGHT_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(action.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ light: 1 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_LIGHT_ID}/state`,
        m: 4,
        b: { light: 1 },
      },
    ]);
  });

  it('logs received actions and BPUP broadcasts', async () => {
    const logs: string[] = [];
    await new Promise<void>((resolve, reject) => {
      server.close(error => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });

    simulator = new BondSimulatorServer({
      logger: message => logs.push(message),
      broadcaster: {
        broadcast: packet => bpupPackets.push(packet),
      },
    });
    server = await simulator.listen(0);
    port = getServerPort(server);

    const action = await request(port, 'PUT', `/v2/devices/${SIM_LIGHT_ID}/actions/ToggleLight`, {}, DEFAULT_TOKEN);

    expect(action.statusCode).to.equal(200);
    expect(logs.some(log => log.includes('Toggle Light (00000001) received PUT action ToggleLight'))).to.equal(true);
    expect(logs.some(log => log.includes('BPUP broadcast devices/00000001/state {"light":1}'))).to.equal(true);
  });

  it('updates light state through PATCH and broadcasts BPUP when changed', async () => {
    const response = await request(port, 'PATCH', `/v2/devices/${SIM_LIGHT_ID}/state`, { light: 1 }, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_LIGHT_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ light: 1 });
    expect(bpupPackets).to.have.length(1);
    expect(bpupPackets[0]).to.deep.include({
      B: DEFAULT_BOND_ID,
      t: `devices/${SIM_LIGHT_ID}/state`,
      m: 4,
    });
    expect(bpupPackets[0].b).to.deep.equal({ light: 1 });
  });

  it('does not broadcast BPUP when PATCH does not change the light state', async () => {
    const response = await request(port, 'PATCH', `/v2/devices/${SIM_LIGHT_ID}/state`, { light: 0 }, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(bpupPackets).to.deep.equal([]);
  });

  it('sets brightness and turns on the dimmable light through SetBrightness', async () => {
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}/actions/SetBrightness`,
      { argument: 72 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ light: 1, brightness: 72 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_DIMMABLE_LIGHT_ID}/state`,
        m: 4,
        b: { light: 1, brightness: 72 },
      },
    ]);
  });

  it('sets brightness to 0 and turns off a dimmable light', async () => {
    await request(
      port,
      'PUT',
      `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}/actions/SetBrightness`,
      { argument: 72 },
      DEFAULT_TOKEN,
    );
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}/actions/SetBrightness`,
      { argument: 0 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ light: 0, brightness: 0 });
  });

  it('patches dimmable light brightness and broadcasts BPUP when changed', async () => {
    const response = await request(
      port,
      'PATCH',
      `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}/state`,
      { brightness: 35 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_DIMMABLE_LIGHT_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ light: 0, brightness: 35 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_DIMMABLE_LIGHT_ID}/state`,
        m: 4,
        b: { light: 0, brightness: 35 },
      },
    ]);
  });

  it('supports SetBrightness on the partial brightness light for negative HomeKit capability testing', async () => {
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_SET_BRIGHTNESS_ONLY_LIGHT_ID}/actions/SetBrightness`,
      { argument: 62 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_SET_BRIGHTNESS_ONLY_LIGHT_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ light: 1, brightness: 62 });
  });

  it('rejects SetBrightness on a light that does not advertise it', async () => {
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_TURN_LIGHT_OFF_ONLY_LIGHT_ID}/actions/SetBrightness`,
      { argument: 62 },
      DEFAULT_TOKEN,
    );

    expect(response.statusCode).to.equal(404);
  });

  it('turns a fan on and off through Bond actions', async () => {
    const turnOn = await request(port, 'PUT', `/v2/devices/${SIM_BASIC_FAN_ID}/actions/TurnOn`, {}, DEFAULT_TOKEN);
    const onState = await request(port, 'GET', `/v2/devices/${SIM_BASIC_FAN_ID}/state`, undefined, DEFAULT_TOKEN);
    const turnOff = await request(port, 'PUT', `/v2/devices/${SIM_BASIC_FAN_ID}/actions/TurnOff`, {}, DEFAULT_TOKEN);
    const offState = await request(port, 'GET', `/v2/devices/${SIM_BASIC_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(turnOn.statusCode).to.equal(200);
    expect(onState.body).to.deep.equal({ power: 1, speed: 1 });
    expect(turnOff.statusCode).to.equal(200);
    expect(offState.body).to.deep.equal({ power: 0, speed: 1 });
    expect(bpupPackets.map(packet => packet.b)).to.deep.equal([
      { power: 1, speed: 1 },
      { power: 0, speed: 1 },
    ]);
  });

  it('sets fan speed and broadcasts the updated fan state', async () => {
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_BASIC_FAN_ID}/actions/SetSpeed`,
      { argument: 3 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_BASIC_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1, speed: 3 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_BASIC_FAN_ID}/state`,
        m: 4,
        b: { power: 1, speed: 3 },
      },
    ]);
  });

  it('sets fan speed to 0 and turns the fan off', async () => {
    await request(
      port,
      'PUT',
      `/v2/devices/${SIM_BASIC_FAN_ID}/actions/SetSpeed`,
      { argument: 2 },
      DEFAULT_TOKEN,
    );
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_BASIC_FAN_ID}/actions/SetSpeed`,
      { argument: 0 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_BASIC_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 0, speed: 0 });
  });

  it('supports fan speed increase and decrease actions', async () => {
    const increase = await request(port, 'PUT', `/v2/devices/${SIM_SPEED_BUTTON_FAN_ID}/actions/IncreaseSpeed`, {}, DEFAULT_TOKEN);
    const decrease = await request(port, 'PUT', `/v2/devices/${SIM_SPEED_BUTTON_FAN_ID}/actions/DecreaseSpeed`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_SPEED_BUTTON_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(increase.statusCode).to.equal(200);
    expect(decrease.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1, speed: 1 });
  });

  it('accepts brightness button fan hold actions without exposing discrete brightness state', async () => {
    const increase = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_BRIGHTNESS_BUTTON_FAN_ID}/actions/StartIncreasingBrightness`,
      {},
      DEFAULT_TOKEN,
    );
    const activeState = await request(port, 'GET', `/v2/devices/${SIM_BRIGHTNESS_BUTTON_FAN_ID}/state`, undefined, DEFAULT_TOKEN);
    const stop = await request(port, 'PUT', `/v2/devices/${SIM_BRIGHTNESS_BUTTON_FAN_ID}/actions/Stop`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_BRIGHTNESS_BUTTON_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(increase.statusCode).to.equal(200);
    expect(activeState.body).to.deep.equal({
      power: 0,
      speed: 1,
      light: 0,
      active_hold: 'StartIncreasingBrightness',
    });
    expect(stop.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({
      power: 0,
      speed: 1,
      light: 0,
    });
  });

  it('tracks up and down light dimmer hold actions until Stop', async () => {
    const start = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_UP_DOWN_DIMMER_FAN_ID}/actions/StartUpLightDimmer`,
      {},
      DEFAULT_TOKEN,
    );
    const activeState = await request(port, 'GET', `/v2/devices/${SIM_UP_DOWN_DIMMER_FAN_ID}/state`, undefined, DEFAULT_TOKEN);
    const stop = await request(port, 'PUT', `/v2/devices/${SIM_UP_DOWN_DIMMER_FAN_ID}/actions/Stop`, {}, DEFAULT_TOKEN);
    const stoppedState = await request(port, 'GET', `/v2/devices/${SIM_UP_DOWN_DIMMER_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(start.statusCode).to.equal(200);
    expect(activeState.body).to.deep.include({
      active_hold: 'StartUpLightDimmer',
    });
    expect(stop.statusCode).to.equal(200);
    expect(stoppedState.body).not.to.have.property('active_hold');
  });

  it('toggles fan direction when advertised', async () => {
    const response = await request(port, 'PUT', `/v2/devices/${SIM_DIRECTION_FAN_ID}/actions/ToggleDirection`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_DIRECTION_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 0, speed: 1, direction: -1 });
  });

  it('toggles up and down fan lights independently', async () => {
    const up = await request(port, 'PUT', `/v2/devices/${SIM_UP_DOWN_LIGHT_FAN_ID}/actions/ToggleUpLight`, {}, DEFAULT_TOKEN);
    const down = await request(port, 'PUT', `/v2/devices/${SIM_UP_DOWN_LIGHT_FAN_ID}/actions/ToggleDownLight`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_UP_DOWN_LIGHT_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(up.statusCode).to.equal(200);
    expect(down.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({
      power: 0,
      speed: 1,
      light: 1,
      up_light: 1,
      down_light: 1,
    });
  });

  it('patches fan state and broadcasts the changed fields', async () => {
    const response = await request(
      port,
      'PATCH',
      `/v2/devices/${SIM_LIGHT_FAN_ID}/state`,
      { power: 1, speed: 2, light: 1 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_LIGHT_FAN_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1, speed: 2, light: 1 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_LIGHT_FAN_ID}/state`,
        m: 4,
        b: { power: 1, speed: 2, light: 1 },
      },
    ]);
  });

  it('toggles a shade open state through ToggleOpen', async () => {
    const response = await request(port, 'PUT', `/v2/devices/${SIM_TOGGLE_SHADE_ID}/actions/ToggleOpen`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_TOGGLE_SHADE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ open: 1 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_TOGGLE_SHADE_ID}/state`,
        m: 4,
        b: { open: 1 },
      },
    ]);
  });

  it('sets normal shade position using Bond-inverted position semantics', async () => {
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_POSITION_SHADE_ID}/actions/SetPosition`,
      { argument: 25 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_POSITION_SHADE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ open: 1, position: 25 });
    expect(bpupPackets[0]).to.deep.include({
      B: DEFAULT_BOND_ID,
      t: `devices/${SIM_POSITION_SHADE_ID}/state`,
      m: 4,
    });
    expect(bpupPackets[0].b).to.deep.equal({ open: 1, position: 25 });
  });

  it('toggles normal position shade between Bond closed and open positions', async () => {
    await request(port, 'PUT', `/v2/devices/${SIM_POSITION_SHADE_ID}/actions/ToggleOpen`, {}, DEFAULT_TOKEN);
    const openState = await request(port, 'GET', `/v2/devices/${SIM_POSITION_SHADE_ID}/state`, undefined, DEFAULT_TOKEN);
    await request(port, 'PUT', `/v2/devices/${SIM_POSITION_SHADE_ID}/actions/ToggleOpen`, {}, DEFAULT_TOKEN);
    const closedState = await request(port, 'GET', `/v2/devices/${SIM_POSITION_SHADE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(openState.body).to.deep.equal({ open: 1, position: 0 });
    expect(closedState.body).to.deep.equal({ open: 0, position: 100 });
  });

  it('uses non-inverted position semantics for awnings', async () => {
    await request(port, 'PUT', `/v2/devices/${SIM_AWNING_SHADE_ID}/actions/ToggleOpen`, {}, DEFAULT_TOKEN);
    const openState = await request(port, 'GET', `/v2/devices/${SIM_AWNING_SHADE_ID}/state`, undefined, DEFAULT_TOKEN);
    await request(port, 'PUT', `/v2/devices/${SIM_AWNING_SHADE_ID}/actions/ToggleOpen`, {}, DEFAULT_TOKEN);
    const closedState = await request(port, 'GET', `/v2/devices/${SIM_AWNING_SHADE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(openState.body).to.deep.equal({ open: 1, position: 100 });
    expect(closedState.body).to.deep.equal({ open: 0, position: 0 });
  });

  it('executes shade preset by moving to a middle position', async () => {
    const response = await request(port, 'PUT', `/v2/devices/${SIM_AWNING_SHADE_ID}/actions/Preset`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_AWNING_SHADE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ open: 1, position: 50 });
  });

  it('toggles fireplace power through TogglePower', async () => {
    const response = await request(port, 'PUT', `/v2/devices/${SIM_BASIC_FIREPLACE_ID}/actions/TogglePower`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_BASIC_FIREPLACE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_BASIC_FIREPLACE_ID}/state`,
        m: 4,
        b: { power: 1 },
      },
    ]);
  });

  it('toggles generic power through TogglePower', async () => {
    const response = await request(port, 'PUT', `/v2/devices/${SIM_GENERIC_ID}/actions/TogglePower`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `/v2/devices/${SIM_GENERIC_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_GENERIC_ID}/state`,
        m: 4,
        b: { power: 1 },
      },
    ]);
  });

  it('sets flame level and turns on the flame fireplace through SetFlame', async () => {
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_FLAME_FIREPLACE_ID}/actions/SetFlame`,
      { argument: 68 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_FLAME_FIREPLACE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1, flame: 68 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_FLAME_FIREPLACE_ID}/state`,
        m: 4,
        b: { power: 1, flame: 68 },
      },
    ]);
  });

  it('sets flame to 0 and turns off the flame fireplace', async () => {
    await request(
      port,
      'PUT',
      `/v2/devices/${SIM_FLAME_FIREPLACE_ID}/actions/SetFlame`,
      { argument: 68 },
      DEFAULT_TOKEN,
    );
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_FLAME_FIREPLACE_ID}/actions/SetFlame`,
      { argument: 0 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_FLAME_FIREPLACE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 0, flame: 0 });
  });

  it('patches flame fireplace state and broadcasts the changed fields', async () => {
    const response = await request(
      port,
      'PATCH',
      `/v2/devices/${SIM_FLAME_FIREPLACE_ID}/state`,
      { power: 1, flame: 35 },
      DEFAULT_TOKEN,
    );
    const state = await request(port, 'GET', `/v2/devices/${SIM_FLAME_FIREPLACE_ID}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1, flame: 35 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_FLAME_FIREPLACE_ID}/state`,
        m: 4,
        b: { power: 1, flame: 35 },
      },
    ]);
  });

  it('turns a fireplace on and off with discrete TurnOn/TurnOff', async () => {
    const path = `/v2/devices/${SIM_ON_OFF_FLAME_FIREPLACE_ID}`;
    // TurnOn twice stays on — unlike TogglePower, repeating it never inverts state.
    await request(port, 'PUT', `${path}/actions/TurnOn`, {}, DEFAULT_TOKEN);
    await request(port, 'PUT', `${path}/actions/TurnOn`, {}, DEFAULT_TOKEN);
    expect((await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN)).body).to.deep.equal({ power: 1, flame: 50 });

    const response = await request(port, 'PUT', `${path}/actions/TurnOff`, {}, DEFAULT_TOKEN);
    expect(response.statusCode).to.equal(200);
    expect((await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN)).body).to.deep.equal({ power: 0, flame: 50 });
  });

  it('rejects TogglePower on a fireplace that only advertises TurnOn/TurnOff', async () => {
    const response = await request(port, 'PUT', `/v2/devices/${SIM_ON_OFF_FLAME_FIREPLACE_ID}/actions/TogglePower`, {}, DEFAULT_TOKEN);
    expect(response.statusCode).to.equal(404);
  });

  it('IncreaseFlame steps the flame up and implicitly turns the fireplace on', async () => {
    const path = `/v2/devices/${SIM_FLAME_BUTTON_FIREPLACE_ID}`;
    const response = await request(port, 'PUT', `${path}/actions/IncreaseFlame`, { argument: 1 }, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 1, flame: 51 });
    expect(bpupPackets).to.deep.equal([
      {
        B: DEFAULT_BOND_ID,
        t: `devices/${SIM_FLAME_BUTTON_FIREPLACE_ID}/state`,
        m: 4,
        b: { power: 1, flame: 51 },
      },
    ]);
  });

  it('DecreaseFlame steps the flame down but never below 1', async () => {
    const path = `/v2/devices/${SIM_FLAME_BUTTON_FIREPLACE_ID}`;
    await request(port, 'PATCH', `${path}/state`, { power: 1, flame: 2 }, DEFAULT_TOKEN);
    await request(port, 'PUT', `${path}/actions/DecreaseFlame`, { argument: 1 }, DEFAULT_TOKEN);
    await request(port, 'PUT', `${path}/actions/DecreaseFlame`, { argument: 1 }, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN);

    expect(state.body).to.deep.equal({ power: 1, flame: 1 });
  });

  it('ignores DecreaseFlame while the fireplace is off', async () => {
    const path = `/v2/devices/${SIM_FLAME_BUTTON_FIREPLACE_ID}`;
    const response = await request(port, 'PUT', `${path}/actions/DecreaseFlame`, { argument: 1 }, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN);

    expect(response.statusCode).to.equal(200);
    expect(state.body).to.deep.equal({ power: 0, flame: 50 });
    expect(bpupPackets).to.deep.equal([]);
  });

  it('turns a light on and off with TurnLightOn/TurnLightOff', async () => {
    const path = `/v2/devices/${SIM_ON_OFF_LIGHT_ID}`;
    const on = await request(port, 'PUT', `${path}/actions/TurnLightOn`, {}, DEFAULT_TOKEN);
    // Repeating TurnLightOn never inverts state, unlike ToggleLight.
    await request(port, 'PUT', `${path}/actions/TurnLightOn`, {}, DEFAULT_TOKEN);
    expect(on.statusCode).to.equal(200);
    expect((await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN)).body).to.deep.equal({ light: 1 });

    await request(port, 'PUT', `${path}/actions/TurnLightOff`, {}, DEFAULT_TOKEN);
    expect((await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN)).body).to.deep.equal({ light: 0 });
  });

  it('rejects ToggleLight on a light that only advertises TurnLightOn/TurnLightOff', async () => {
    const response = await request(port, 'PUT', `/v2/devices/${SIM_ON_OFF_LIGHT_ID}/actions/ToggleLight`, {}, DEFAULT_TOKEN);
    expect(response.statusCode).to.equal(404);
  });

  it('advertises both toggle and explicit light actions on the on/off light fan', async () => {
    const fan = await request(port, 'GET', `/v2/devices/${SIM_ON_OFF_LIGHT_FAN_ID}`, undefined, DEFAULT_TOKEN);
    expect(fan.body.actions).to.include.members(['ToggleLight', 'TurnLightOn', 'TurnLightOff']);
  });

  it('turns up and down lights on and off independently', async () => {
    const path = `/v2/devices/${SIM_ON_OFF_UP_DOWN_LIGHT_FAN_ID}`;
    await request(port, 'PUT', `${path}/actions/TurnUpLightOn`, {}, DEFAULT_TOKEN);
    await request(port, 'PUT', `${path}/actions/TurnDownLightOn`, {}, DEFAULT_TOKEN);
    await request(port, 'PUT', `${path}/actions/TurnUpLightOff`, {}, DEFAULT_TOKEN);
    const state = await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN);

    expect(state.body).to.deep.include({ light: 1, up_light: 0, down_light: 1 });
  });

  describe('Somfy-style shade (#262)', () => {
    const path = `/v2/devices/${SIM_SOMFY_SHADE_ID}`;

    it('advertises discrete Open/Close plus Hold', async () => {
      const shade = await request(port, 'GET', path, undefined, DEFAULT_TOKEN);
      expect(shade.body.actions).to.deep.equal(['Open', 'Close', 'ToggleOpen', 'Hold', 'Preset']);
    });

    it('opens and closes with discrete actions', async () => {
      await request(port, 'PUT', `${path}/actions/Open`, {}, DEFAULT_TOKEN);
      await request(port, 'PUT', `${path}/actions/Open`, {}, DEFAULT_TOKEN);
      expect((await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN)).body).to.deep.equal({ open: 1 });

      await request(port, 'PUT', `${path}/actions/Close`, {}, DEFAULT_TOKEN);
      expect((await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN)).body).to.deep.equal({ open: 0 });
    });

    it('reports open after Preset ("My")', async () => {
      await request(port, 'PUT', `${path}/actions/Preset`, {}, DEFAULT_TOKEN);
      expect((await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN)).body).to.deep.equal({ open: 1 });
    });

    it('reports open after Hold, as the Bond API describes', async () => {
      const response = await request(port, 'PUT', `${path}/actions/Hold`, {}, DEFAULT_TOKEN);
      const state = await request(port, 'GET', `${path}/state`, undefined, DEFAULT_TOKEN);

      expect(response.statusCode).to.equal(200);
      expect(state.body).to.deep.equal({ open: 1 });
      expect(bpupPackets).to.deep.equal([
        {
          B: DEFAULT_BOND_ID,
          t: `devices/${SIM_SOMFY_SHADE_ID}/state`,
          m: 4,
          b: { open: 1 },
        },
      ]);
    });
  });

  it('rejects SetFlame on a fireplace that does not advertise it', async () => {
    const response = await request(
      port,
      'PUT',
      `/v2/devices/${SIM_BASIC_FIREPLACE_ID}/actions/SetFlame`,
      { argument: 68 },
      DEFAULT_TOKEN,
    );

    expect(response.statusCode).to.equal(404);
  });
});
