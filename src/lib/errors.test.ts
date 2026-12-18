import { describe, expect, it } from 'vitest';

import { KEY_ERROR_TEXT, KeyError, errorMessage, keyErrorCode } from './errors';

describe('errorMessage', () => {
  it("takes an Error's message", () => {
    expect(errorMessage(new TypeError('boom'))).toBe('boom');
  });

  it('does not stringify a thrown non-Error, which may carry key material', () => {
    expect(errorMessage('secret-ish string')).toBe('Unknown error');
    expect(errorMessage({ message: 'not an Error' })).toBe('Unknown error');
  });
});

describe('KeyError', () => {
  it('carries its code across a rethrow', () => {
    const error = new KeyError('wrong-passphrase', 'checkints differ');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('KeyError');
    expect(error.message).toBe('checkints differ');
    expect(keyErrorCode(error)).toBe('wrong-passphrase');
  });

  it('defaults anything else to internal', () => {
    expect(keyErrorCode(new Error('wrong passphrase'))).toBe('internal');
    expect(keyErrorCode(undefined)).toBe('internal');
  });

  it('has wording for every code', () => {
    for (const text of Object.values(KEY_ERROR_TEXT)) expect(text).toMatch(/\w/);
  });
});
