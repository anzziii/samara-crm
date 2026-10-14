// Run only against a disposable local PostgreSQL cluster; no production credentials.
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const bin = process.env.SAMARA_POSTGRES_BIN || 'C:/Program Files/PostgreSQL/17/bin';
const directory = mkdtempSync(join(tmpdir(), 'samara-automation-test-'));
const port = '55439';
function run(name, args) {
  // pg_ctl's detached server must not inherit a pipe that keeps Node waiting.
  const result = spawnSync(join(bin, `${name}.exe`), args, { encoding: 'utf8', windowsHide: true, ...(name === 'pg_ctl' ? { stdio: 'ignore' } : {}) });
  if (result.status !== 0) throw new Error(`${name}: ${result.stderr || result.stdout || result.error}`);
  return result;
}
const query = (file) => run('psql', ['-X', '-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-f', resolve(file)]);
let started = false;
try {
  run('initdb', ['-D', directory, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8', '--locale=C']);
  run('pg_ctl', ['-D', directory, '-l', join(directory, 'postgres.log'), '-o', `-p ${port} -h 127.0.0.1`, '-w', 'start']);
  started = true;
  query('tests/booking-automation-bootstrap.sql');
  for (const file of readdirSync('supabase/migrations').sort()) {
    if (file.endsWith('.sql') && !file.includes('schedule_block_expiry')) query(join('supabase/migrations', file));
  }
  const result = query('tests/booking-automation.sql');
  process.stdout.write(result.stderr || 'Booking automation integration checks passed.\n');
} finally {
  if (started) run('pg_ctl', ['-D', directory, '-m', 'fast', '-w', 'stop']);
  // Retain the stopped disposable cluster for diagnostics; no live data was used.
}
