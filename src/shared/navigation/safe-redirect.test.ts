import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveSafeRedirect } from './safe-redirect';

describe('resolveSafeRedirect', () => {
  it('acepta rutas internas con query y hash', () => {
    assert.equal(resolveSafeRedirect('/pacientes/abc?tab=archivos'), '/pacientes/abc?tab=archivos');
    assert.equal(resolveSafeRedirect('/agenda#hoy'), '/agenda#hoy');
  });

  it('rechaza lo que podría salir del sitio', () => {
    assert.equal(resolveSafeRedirect('//evil.com'), null);
    assert.equal(resolveSafeRedirect('https://evil.com'), null);
    assert.equal(resolveSafeRedirect('/ok?next=https://evil.com'), null);
    assert.equal(resolveSafeRedirect('/\\evil.com'), null);
    assert.equal(resolveSafeRedirect('/a\nb'), null);
    assert.equal(resolveSafeRedirect('pacientes'), null);
  });

  it('rechaza valores que no son texto', () => {
    assert.equal(resolveSafeRedirect(undefined), null);
    assert.equal(resolveSafeRedirect(['/pacientes']), null);
    assert.equal(resolveSafeRedirect(''), null);
  });

  it('no vuelve al login', () => {
    assert.equal(resolveSafeRedirect('/login'), null);
    assert.equal(resolveSafeRedirect('/login?expired=true'), null);
  });
});
