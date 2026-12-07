// Gates: un slug que es prefijo de otro (`pagos` y `pagos-mp`) no deja pasar la pieza del otro pedido.
// La pieza por pedido es exactamente `<slug>-<tipo>`; `pagos-mp-preview` en el pedido `pagos` es de otro pedido.
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolverPieza } from '../scripts/verify-aprobacion-humana.mjs';

test('slug prefijo de otro: la pieza del pedido largo se rechaza en el pedido corto', () => {
  assert.throws(() => resolverPieza('pagos-mp-preview', 'pagos'), /pieza de otro pedido/u);
  assert.throws(() => resolverPieza('pagos-mp-boceto', 'pagos'), /pieza de otro pedido/u);
});

test('la pieza exacta del pedido activo y la forma corta siguen valiendo', () => {
  assert.equal(resolverPieza('pagos-preview', 'pagos'), 'pagos-preview');
  assert.equal(resolverPieza('preview', 'pagos'), 'pagos-preview');
  assert.equal(resolverPieza('pagos-mp-preview', 'pagos-mp'), 'pagos-mp-preview');
});

test('sin slug, modo viejo: la pieza pasa tal cual', () => {
  assert.equal(resolverPieza('pagos-mp-preview', null), 'pagos-mp-preview');
});
