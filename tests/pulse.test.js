import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BPM, createPulse, nextStepDelaySeconds, pulseValue, stepSeconds } from '../js/pulse.js';

test('pulse usa BPM por defecto y expone estado', () => {
  const pulse = createPulse();
  assert.equal(pulse.getBpm(), BPM);
  const s = pulse.getState();
  assert.equal(s.bpm, BPM);
  assert.equal(s.elapsedMs, 0);
  assert.equal(s.beat, 0);
  assert.equal(s.step, 0);
  assert.equal(s.value, 1);
});

test('update avanza fase y detecta cruces de beat y step', () => {
  const pulse = createPulse({ bpm: 120 }); // beat 500ms, step 125ms
  let r = pulse.update(0);
  assert.equal(r.beatCrossed, false);
  assert.equal(r.stepCrossed, false);
  r = pulse.update(124);
  assert.equal(r.stepCrossed, false);
  r = pulse.update(2);
  assert.equal(r.stepCrossed, true);
  assert.equal(pulse.getStep(), 1);
  r = pulse.update(375); // total 501ms
  assert.equal(r.beatCrossed, true);
  assert.equal(pulse.getBeat(), 1);
});

test('getValue decae dentro del beat y vuelve a pico al cruzar', () => {
  const pulse = createPulse({ bpm: 120 });
  pulse.update(1);
  const start = pulse.getValue();
  pulse.update(200);
  const mid = pulse.getValue();
  pulse.update(250);
  const late = pulse.getValue();
  pulse.update(60); // crosses 500ms beat
  const next = pulse.getValue();
  assert.ok(start > 0.95);
  assert.ok(mid < start);
  assert.ok(late < mid);
  assert.ok(next > late);
  assert.ok(next > 0.9);
});

test('reset vuelve al estado inicial', () => {
  const pulse = createPulse({ bpm: 100 });
  pulse.update(1234);
  pulse.reset();
  assert.equal(pulse.getElapsedMs(), 0);
  assert.equal(pulse.getBeat(), 0);
  assert.equal(pulse.getStep(), 0);
  assert.equal(pulse.getValue(), 1);
});

test('pulseValue está acotado', () => {
  assert.equal(pulseValue(0), 1);
  assert.equal(pulseValue(1), 0);
  assert.ok(pulseValue(0.5) > 0 && pulseValue(0.5) < 1);
  assert.equal(pulseValue(-1), 1);
  assert.equal(pulseValue(2), 0);
});

test('nextStepDelaySeconds cuantiza a la siguiente semicorchea', () => {
  assert.ok(Math.abs(stepSeconds(120) - 0.125) < 1e-6);
  const d1 = nextStepDelaySeconds(0.126, 120, 0.03); // next at 0.25, delay 0.124
  assert.ok(d1 > 0.1 && d1 < 0.13);
  const d2 = nextStepDelaySeconds(0.24, 120, 0.03); // next at 0.25, delay 0.01 <= grace
  assert.equal(d2, 0);
  const d3 = nextStepDelaySeconds(0.25, 120, 0.001); // exactly on boundary -> next step
  assert.ok(Math.abs(d3 - 0.125) < 1e-6);
  assert.equal(nextStepDelaySeconds(1, 0, 0.03), 0);
});
