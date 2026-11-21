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

test('peptide syringe sliders stay in sync and update the displayed U-100 capacity', () => {
  const { elements, syringe, syringeVolume, update } = loadPeptideCalculator();

  syringeVolume.value = '0.5';
  syringeVolume.dispatchEvent(new Event('input'));
  update();

  assert.equal(syringe.value, '50');
  assert.equal(elements['pep-syringe-out'].textContent, '50 IE · 0,5 ml');
  assert.equal(elements['pep-syringe-volume-out'].textContent, '0,5 ml');
  assert.equal(elements['pep-meter-max'].textContent, '50 IE');

  syringe.value = '37';
  syringe.dispatchEvent(new Event('input'));
  update();

  assert.equal(syringeVolume.value, '0.37');
  assert.equal(elements['pep-syringe-out'].textContent, '37 IE · 0,37 ml');
  assert.equal(elements['pep-syringe-volume-out'].textContent, '0,37 ml');
  assert.equal(syringeVolume.attributes['aria-valuetext'], '0,37 ml');
});

test('peptide calculator labels the unit slider and offers a continuous volume slider', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'rechner', 'peptide', 'index.html'), 'utf8');

  assert.match(html, /Spritzeneinheiten \(U-100\)/);
  assert.doesNotMatch(html, /Spritzengröße/);
  assert.match(html, /id="pep-syringe-volume" name="syringeVolume" type="range" min="0\.3" max="1" step="0\.01"/);
  assert.match(html, /0,3 ml<\/span><span[^>]*>0,5 ml<\/span><span[^>]*>1 ml/);
  assert.equal((html.match(/data-glass-slider/g) || []).length, 2);
});
