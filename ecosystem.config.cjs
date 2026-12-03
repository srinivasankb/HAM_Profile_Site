const path = require('node:path');

const dataDir = path.join(__dirname, 'data');

/** PM2 on the VPS — see README “502 Bad Gateway”. */
module.exports = {
  apps: [
    {
      name: 'vu35kb-web',
      script: './dist/server/entry.mjs',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      env: {
        HOST: '127.0.0.1',
        PORT: '4321',
        APRS_DATA_DIR: dataDir,
      },
    },
    {
      name: 'vu35kb-aprs-worker',
      script: './aprs-worker.mjs',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      env: {
        APRS_DATA_DIR: dataDir,
        APRS_SERVERS: 'rotate.aprs2.net,asia.aprs2.net',
        APRS_FILTER: 'p/VU35KB',
      },
    },
  ],
};