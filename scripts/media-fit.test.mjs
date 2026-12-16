/**
 * Regla de composición por resolución real (src/templates/core/media/fit.ts).
 * Caso de origen: OH CHICLI, capturas de Instagram de 556 px estiradas a 1440 px en la portada.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaFit, density, MIN_DENSITY } from '../src/templates/core/media/fit.ts';

const ESCRITORIO = 1440;
const CELULAR = 390;

test('una foto que alcanza va a todo el ancho (pleno)', () => {
  assert.equal(mediaFit({ w: 1920, h: 1080 }, 1, ESCRITORIO), 'pleno');
  assert.equal(mediaFit({ w: 1200, h: 600 }, 3, ESCRITORIO), 'pleno'); // densidad 0,83 ≥ 0,8
});

test('una captura de 556 px no se estira en escritorio', () => {
  assert.ok(density({ w: 556, h: 741 }, ESCRITORIO) < MIN_DENSITY);
  assert.equal(mediaFit({ w: 556, h: 741 }, 3, ESCRITORIO), 'tira', 'varias verticales: tira');
  assert.equal(mediaFit({ w: 556, h: 741 }, 1, ESCRITORIO), 'lamina', 'una sola: lámina');
  assert.equal(mediaFit({ w: 640, h: 360 }, 3, ESCRITORIO), 'lamina', 'apaisadas chicas: lámina, no tira');
});

test('en celular la misma captura alcanza: pleno', () => {
  assert.equal(mediaFit({ w: 556, h: 741 }, 3, CELULAR), 'pleno');
  assert.equal(mediaFit({ w: 640, h: 360 }, 1, CELULAR), 'pleno');
});

test('sin medida o sin marco: lo de siempre (pleno)', () => {
  assert.equal(mediaFit(null, 2, ESCRITORIO), 'pleno');
  assert.equal(mediaFit({ w: 0, h: 0 }, 2, ESCRITORIO), 'pleno');
  assert.equal(mediaFit({ w: 556, h: 741 }, 2, 0), 'pleno');
});
