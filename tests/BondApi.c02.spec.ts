import { expect } from 'chai';
import 'mocha';
import nock from 'nock';
import sinon from 'sinon';

import { BondApi } from '../src/BondApi';
import { BondPlatform } from '../src/platform';
import { DeviceFactory } from './factories/device';
import { createMockPlatform } from './helpers/platformStubs';

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

function observe(promise: Promise<void>) {
  const state = { settled: false };

  void promise.then(() => {
    state.settled = true;
  });

  return state;
}

describe('C02 queued action promise semantics', () => {
  let clock: ReturnType<typeof sinon.useFakeTimers>;

  const fan1 = DeviceFactory.createDevice({ id: 'fan1' });
  const fan2 = DeviceFactory.createDevice({ id: 'fan2' });

  beforeEach(() => {
    nock.disableNetConnect();

    clock = sinon.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout'],
    });
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
    nock.cleanAll();
    nock.enableNetConnect();
  });

  function harness(ms?: number) {
    const platform =
      createMockPlatform() as unknown as BondPlatform;

    const api = new BondApi(
      platform,
      'synthetic-token',
      '192.0.2.1',
      ms,
    );

    const requests: Array<{
      uri: string;
      completion: Deferred;
    }> = [];

    sinon.stub(api as any, 'request').callsFake(
      (...args: any[]) => {
        const completion = deferred();

        requests.push({
          uri: args[1] as string,
          completion,
        });

        return completion.promise;
      },
    );

    return { api, requests };
  }

  it('C02-R01 first action waits for request completion', async () => {
    const { api, requests } = harness(100);

    const promise = api.toggleFan(fan1, true);
    const state = observe(promise);

    await clock.tickAsync(0);

    expect(requests).to.have.length(1);

    const earlySettlement = state.settled;

    requests[0].completion.resolve();

    await promise;
    await clock.tickAsync(100);

    expect(state.settled).to.equal(true);

    expect(
      earlySettlement,
      'C02_EARLY_FIRST',
    ).to.equal(false);
  });

  it('C02-R02 queued action remains pending before dispatch', async () => {
    const { api, requests } = harness(100);

    const first = api.toggleFan(fan1, true);
    const second = api.toggleFan(fan2, false);
    const state = observe(second);

    await clock.tickAsync(99);

    expect(requests).to.have.length(1);

    const earlySettlement = state.settled;

    requests[0].completion.resolve();
    await first;

    await clock.tickAsync(1);

    expect(requests).to.have.length(2);

    requests[1].completion.resolve();

    await second;
    await clock.tickAsync(100);

    expect(
      earlySettlement,
      'C02_EARLY_QUEUED',
    ).to.equal(false);
  });

  it('C02-R03 each promise tracks its own request completion', async () => {
    const { api, requests } = harness(100);

    const first = api.toggleFan(fan1, true);
    const second = api.toggleFan(fan2, false);

    const a = observe(first);
    const b = observe(second);

    await clock.tickAsync(100);

    expect(requests).to.have.length(2);

    const beforeCompletion = [a.settled, b.settled];

    // Complete B before A to prove independent settlement.
    requests[1].completion.resolve();

    await second;
    await clock.tickAsync(0);

    const afterSecond = [a.settled, b.settled];

    requests[0].completion.resolve();

    await first;
    await clock.tickAsync(100);

    expect([a.settled, b.settled]).to.deep.equal([true, true]);

    expect(
      [beforeCompletion, afterSecond],
      'C02_INDIVIDUAL_COMPLETION',
    ).to.deep.equal([
      [false, false],
      [false, true],
    ]);
  });

  it('C02-P01 preserves FIFO spacing and overlapping requests', async () => {
    const { api, requests } = harness(100);

    const promises = [
      api.toggleFan(fan1, true),
      api.toggleFan(fan2, false),
      api.setFanSpeed(fan1, 3),
    ];

    expect(requests).to.have.length(1);
    expect(requests[0].uri).to.include('/fan1/actions/TurnOn');

    await clock.tickAsync(99);
    expect(requests).to.have.length(1);

    await clock.tickAsync(1);
    expect(requests).to.have.length(2);
    expect(requests[1].uri).to.include('/fan2/actions/TurnOff');

    await clock.tickAsync(99);
    expect(requests).to.have.length(2);

    await clock.tickAsync(1);
    expect(requests).to.have.length(3);
    expect(requests[2].uri).to.include('/fan1/actions/SetSpeed');

    // All three requests were dispatched without waiting
    // for completion of the preceding requests.
    requests.forEach(request => request.completion.resolve());

    await Promise.all(promises);
    await clock.tickAsync(100);
  });

  it('C02-P02 preserves completion semantics without spacing', async () => {
    const { api, requests } = harness();

    const promise = api.toggleFan(fan1, true);
    const state = observe(promise);

    await clock.tickAsync(0);

    expect(requests).to.have.length(1);
    expect(state.settled).to.equal(false);

    requests[0].completion.resolve();

    await promise;

    expect(state.settled).to.equal(true);
  });
});
