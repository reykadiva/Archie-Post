const statusLib = require('./status');

const lock = statusLib.lockState();
if (lock.running) console.log(`HIDUP (pid ${lock.pid})`);
else if (lock.stale) console.log(`TIDAK MERESPON (pid ${lock.pid})`);
else console.log('MATI');
