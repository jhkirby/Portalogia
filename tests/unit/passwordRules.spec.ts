// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { test, expect } from '@playwright/test';
import { checkPassword, clampPassword, passwordLength, ruleMessage } from '../../src/shared/passwordRules';

// The app password's rules (settings.md): 8 to 30 characters, no spaces of any kind.

test('8 to 30 characters are allowed, 7 and 31 are not', () => {
  expect(checkPassword('a'.repeat(7))).toEqual({ valid: false, missed: ['min'] });
  expect(checkPassword('a'.repeat(8))).toEqual({ valid: true, missed: [] });
  expect(checkPassword('a'.repeat(30))).toEqual({ valid: true, missed: [] });
  expect(checkPassword('a'.repeat(31))).toEqual({ valid: false, missed: ['max'] });
  expect(checkPassword('')).toEqual({ valid: false, missed: ['min'] });
});

test('no white space of any kind', () => {
  for (const space of [' ', '\t', '\u00a0', '\u3000', '\n']) {
    expect(checkPassword(`abcd${space}efgh`).missed).toEqual(['spaces']);
  }
});

test('a character outside the BMP counts once, and letters of any language are allowed', () => {
  expect(passwordLength('🔒🔒🔒🔒')).toBe(4);
  expect(checkPassword('🔒'.repeat(8)).valid).toBe(true);
  expect(checkPassword('🔒'.repeat(30)).valid).toBe(true);
  expect(checkPassword('🔒'.repeat(31)).valid).toBe(false);
  expect(checkPassword('пароль-ключ').valid).toBe(true);
  expect(checkPassword('密码密码密码密码').valid).toBe(true);
});

test('the tooltip names every rule missed', () => {
  expect(ruleMessage(checkPassword('long-enough'))).toBe('Valid password');
  expect(ruleMessage(checkPassword('a b'))).toBe('At least 8 characters · No spaces');
  expect(ruleMessage(checkPassword(`${'a'.repeat(31)} `))).toBe('At most 30 characters · No spaces');
});

test('cutting to 30 never splits a character', () => {
  expect(clampPassword('a'.repeat(40))).toBe('a'.repeat(30));
  expect(clampPassword('🔒'.repeat(31))).toBe('🔒'.repeat(30));
  expect(clampPassword('short')).toBe('short');
});
