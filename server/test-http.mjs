import { randomInt } from 'node:crypto';

// Windows may assign a port forbidden by Fetch when listen(0) is used. The
// dynamic/private range is above every forbidden Fetch port. Keep real HTTP.
export async function listenForHttpTests(server, choosePort = () => randomInt(49152, 65536)) {
  for (let attempt = 0; attempt < 16; attempt++) {
    const port = choosePort();
    if (!Number.isInteger(port) || port < 49152 || port > 65535) throw new Error('Test HTTP port must be in the dynamic/private range');
    try {
      await new Promise((resolve, reject) => {
        const ready = () => { server.off('error', failed); resolve(); };
        const failed = error => { server.off('listening', ready); reject(error); };
        server.once('listening', ready); server.once('error', failed);
        server.listen(port, '127.0.0.1');
      });
      return;
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || attempt === 15) throw error;
    }
  }
}
