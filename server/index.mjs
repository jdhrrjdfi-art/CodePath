import { createTutorServer } from './app.mjs';
import { tutorConfiguration } from './configuration.mjs';
const { provider, state, kind, engine } = tutorConfiguration();
const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const port = Number(process.env.TUTOR_PORT || 8787);
const server = createTutorServer({ provider, origin, configurationState: state, providerKind: kind, providerEngine: engine }).listen(port, '127.0.0.1', () => console.log('CodePath tutor on 127.0.0.1:' + port + (provider ? ' (provider configured, generation not verified)' : ' (not connected)')));

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  provider?.dispose?.();
  server.close();
  server.closeAllConnections();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
