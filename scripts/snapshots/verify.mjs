import { verifySnapshot } from './snapshot.mjs';

try {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/snapshots/verify.mjs <archive.zip>');
  console.log(JSON.stringify(verifySnapshot(process.argv[2]), null, 2));
} catch (error) {
  console.error('Snapshot verification failed: ' + error.message);
  process.exitCode = 1;
}
