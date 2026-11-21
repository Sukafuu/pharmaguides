'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function createElement(value = '') {
  const listeners = {};
  return {
    value,
    textContent: '',
    style: {},
    hidden: false,
    attributes: {},
    classList: {
      toggle() {},
      add() {},
      remove() {}
    },
    setAttribute(name, content) {
      this.attributes[name] = content;
    },
    addEventListener(type, listener) {
      (listeners[type] ||= []).push(listener);
    },
    dispatchEvent(event) {
      for (const listener of listeners[event.type] || []) listener(event);
      return true;
    }
  };
}

function loadPeptideCalculator() {
  const amount = createElement('5');
  const water = createElement('2');
  const dose = createElement('250');
  const syringe = createElement('100');
  const syringeVolume = createElement('2');
  const doseUnitLabel = createElement();
  const doseUnitRadio = { value: 'mcg' };
  const formListeners = {};
  const form = {
    elements: { amount, water, dose, syringe, syringeVolume },
    addEventListener(type, listener) {
      (formListeners[type] ||= []).push(listener);
    },
    querySelector(selector) {
      if (selector === '[data-dose-unit]') return doseUnitLabel;
      if (selector === 'input[name="doseUnit"]:checked') return doseUnitRadio;
      return null;
    },
    dispatchEvent(event) {
      for (const listener of formListeners[event.type] || []) listener(event);
    }
  };
  const ids = [
    'pep-syringe-out',
    'pep-syringe-volume-out',
    'pep-meter-max',
    'pep-units',
    'pep-volume',
    'pep-conc',
    'pep-per-unit',
    'pep-doses',
    'pep-formula',
    'pep-meter',
    'pep-warning'
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, createElement()]));
  elements['peptide-calc'] = form;
  const document = {
    querySelectorAll: () => [],
    getElementById: (id) => elements[id] || null
  };
  class MockEvent {
    constructor(type) {
      this.type = type;
    }
  }
  const script = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'rechner.js'), 'utf8');
  vm.runInNewContext(script, { document, Event: MockEvent });
  return {
    elements,
    form,
    syringe,
    syringeVolume,
    update: () => form.dispatchEvent(new MockEvent('input'))
  };
}

test('peptide syringe controls remain independent and show their separate values', () => {
  const { elements, syringe, syringeVolume, update } = loadPeptideCalculator();

  syringeVolume.value = '1';
  syringeVolume.dispatchEvent(new Event('input'));
  update();

  assert.equal(syringe.value, '100');
  assert.equal(elements['pep-syringe-out'].textContent, '100 IE');
  assert.equal(elements['pep-syringe-volume-out'].textContent, '0,5 ml');
  assert.equal(elements['pep-meter-max'].textContent, '100 IE');

  syringe.value = '30';
  syringe.dispatchEvent(new Event('input'));
  update();

  assert.equal(syringeVolume.value, '1');
  assert.equal(elements['pep-syringe-out'].textContent, '30 IE');
  assert.equal(elements['pep-syringe-volume-out'].textContent, '0,5 ml');
  assert.equal(elements['pep-meter-max'].textContent, '30 IE');
  assert.equal(syringeVolume.attributes['aria-valuetext'], '0,5 ml');
});

test('peptide volume slider offers only the three labeled syringe sizes', () => {
  const { elements, syringeVolume, update } = loadPeptideCalculator();
  const steps = ['0,3 ml', '0,5 ml', '1 ml'];

  steps.forEach((value, index) => {
    syringeVolume.value = String(index);
    syringeVolume.dispatchEvent(new Event('input'));
    update();
    assert.equal(elements['pep-syringe-volume-out'].textContent, value);
    assert.equal(syringeVolume.attributes['aria-valuetext'], value);
  });
});

test('peptide unit calculation uses the selected syringe capacity ratio', () => {
  const { elements, syringe, syringeVolume, update } = loadPeptideCalculator();

  syringe.value = '30';
  syringeVolume.value = '1';
  update();

  assert.equal(elements['pep-units'].textContent, '6');
  assert.equal(elements['pep-volume'].textContent, '0,1');
  assert.equal(elements['pep-per-unit'].textContent, '41,7');
  assert.equal(elements['pep-meter-max'].textContent, '30 IE');
  assert.match(elements['pep-formula'].textContent, /0,1 ml × 60 IE\/ml = 6 IE/);
});

test('peptide calculator labels independent stepped syringe sliders', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'rechner', 'peptide', 'index.html'), 'utf8');

  assert.match(html, /Spritzeneinheiten<\/label>/);
  assert.doesNotMatch(html, /Spritzengröße/);
  assert.doesNotMatch(html, /U-100/);
  assert.match(html, /id="pep-syringe" name="syringe" type="range" min="10" max="100" step="10"/);
  assert.match(html, /id="pep-syringe-volume" name="syringeVolume" type="range" min="0" max="2" step="1"/);
  assert.match(html, /0,3 ml<\/span><span style="--r: 0\.5">0,5 ml<\/span><span[^>]*>1 ml/);
  assert.equal((html.match(/data-glass-slider/g) || []).length, 2);
});

test('glass slider thumb jumps directly to each native range step', () => {
  function makeSlider(min, max, value) {
    const input = createElement(String(value));
    input.min = String(min);
    input.max = String(max);
    const thumb = createElement();
    thumb.offsetWidth = 20;
    const fill = createElement();
    const root = createElement();
    root.clientWidth = 100;
    root.querySelector = (selector) => ({
      'input[type="range"]': input,
      '.glass-slider-thumb': thumb,
      '.glass-slider-fill': fill
    }[selector]);
    return { root, input, thumb, fill };
  }

  const units = makeSlider(10, 100, 10);
  const volume = makeSlider(0, 2, 0);
  const document = {
    querySelectorAll: () => [units.root, volume.root],
    getElementById: () => null
  };
  class MockResizeObserver {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      this.callback();
    }
  }
  const script = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'rechner.js'), 'utf8');
  vm.runInNewContext(script, {
    document,
    window: { addEventListener() {}, removeEventListener() {} },
    ResizeObserver: MockResizeObserver
  });

  units.input.value = '20';
  units.input.dispatchEvent(new Event('input'));
  assert.equal(units.thumb.style.transform, 'translateX(18.88888888888889px)');

  volume.input.value = '1';
  volume.input.dispatchEvent(new Event('input'));
  assert.equal(volume.thumb.style.transform, 'translateX(50px)');
});
