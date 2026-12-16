#!/usr/bin/env node
/**
 * Hash a password for the TERRITORY_USERS environment variable.
 *
 * The printed hash is the entire "hash" field. Do not commit it.
 * This repository is public.
 *
 * Format (8 dollar-separated fields, no spaces):
 *   scrypt$v1$<N>$<r>$<p>$<keylen>$<saltBase64url>$<hashBase64url>
 *
 *   1. scrypt          algorithm name
 *   2. v1              format version
 *   3. N               CPU/memory cost. This script writes 131072 (2^17).
 *   4. r               block size. This script writes 8.
 *   5. p               parallelization. This script writes 1.
 *   6. keylen          derived key length in bytes. This script writes 32.
 *   7. salt            16 random bytes, unpadded base64url
 *   8. hash            32-byte scrypt output, unpadded base64url
 *
 * Node crypto.scrypt options:
 *   { cost: 131072, blockSize: 8, parallelization: 1, maxmem: 256 MiB }
 * Password bytes are UTF-8, unmodified (not trimmed).
 *
 * Usage:
 *   printf '%s' 'your password' | node scripts/hash-territory-password.mjs
 *   node scripts/hash-territory-password.mjs 'your password'
 *
 * Stdin is preferred. A shell argument can land in shell history.
 * One trailing newline is removed from stdin so `echo` is safe.
 * The hash is printed on stdout. Nothing else is.
 *
 * Put it in Vercel as one line of JSON, then redeploy:
 *   [{"username":"sean","hash":"<paste hash here>"}]
 *
 * Add another person by appending an object. No code change.
 */

import { readFileSync } from 'node:fs';
import { hashTerritoryPassword } from '../lib/territory/password.mjs';

function usage() {
  console.error('Usage: printf %s \'your password\' | node scripts/hash-territory-password.mjs');
  console.error('   or: node scripts/hash-territory-password.mjs \'your password\'');
}

function readPassword() {
  const args = process.argv.slice(2);
  if (args.length > 1) {
    console.error('Pass one password, or pipe it on stdin. Quote it if it contains spaces.');
    process.exit(1);
  }
  if (args.length === 1) {
    if (args[0] === '--help' || args[0] === '-h') {
      usage();
      process.exit(0);
    }
    if (args[0] === '') {
      console.error('Password is empty.');
      process.exit(1);
    }
    console.error('Warning: a password passed as an argument may be saved in shell history.');
    console.error('Prefer: printf %s \'your password\' | node scripts/hash-territory-password.mjs');
    return args[0];
  }
  if (process.stdin.isTTY) {
    usage();
    process.exit(1);
  }
  const input = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (!input) {
    console.error('Password is empty.');
    process.exit(1);
  }
  return input;
}

const password = readPassword();

try {
  const hash = await hashTerritoryPassword(password);
  process.stdout.write(`${hash}\n`);
} catch (err) {
  console.error(err instanceof Error ? err.message : 'Could not hash password.');
  process.exit(1);
}
