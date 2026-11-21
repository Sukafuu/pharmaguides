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
  const syringeVolume = createElement('1');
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

  syringeVolume.value = '2';
  syringeVolume.dispatchEvent(new Event('input'));
  update();

  assert.equal(syringe.value, '100');
  assert.equal(elements['pep-syringe-out'].textContent, '100 IE');
  assert.equal(elements['pep-syringe-volume-out'].textContent, '0,5 ml');
  assert.equal(elements['pep-meter-max'].textContent, '100 IE');

  syringe.value = '30';
  syringe.dispatchEvent(new Event('input'));
  update();

  assert.equal(syringeVolume.value, '2');
  assert.equal(elements['pep-syringe-out'].textContent, '30 IE');
  assert.equal(elements['pep-syringe-volume-out'].textContent, '0,5 ml');
  assert.equal(elements['pep-meter-max'].textContent, '30 IE');
  assert.equal(syringeVolume.attributes['aria-valuetext'], '0,5 ml');
});

test('peptide volume slider snaps through centered values between its labeled sizes', () => {
  const { elements, syringeVolume, update } = loadPeptideCalculator();
  const steps = ['0,3 ml', '0,4 ml', '0,5 ml', '0,75 ml', '1 ml'];

  steps.forEach((value, index) => {
    syringeVolume.value = String(index);
    syringeVolume.dispatchEvent(new Event('input'));
    update();
    assert.equal(elements['pep-syringe-volume-out'].textContent, value);
    assert.equal(syringeVolume.attributes['aria-valuetext'], value);
  });
});

test('peptide calculator labels independent stepped syringe sliders', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'rechner', 'peptide', 'index.html'), 'utf8');

  assert.match(html, /Spritzeneinheiten \(U-100\)/);
  assert.doesNotMatch(html, /Spritzengröße/);
  assert.match(html, /id="pep-syringe" name="syringe" type="range" min="10" max="100" step="10"/);
  assert.match(html, /id="pep-syringe-volume" name="syringeVolume" type="range" min="0" max="4" step="1"/);
  assert.match(html, /0,3 ml<\/span><span style="--r: 0\.5">0,5 ml<\/span><span[^>]*>1 ml/);
  assert.equal((html.match(/data-glass-slider/g) || []).length, 2);
});
