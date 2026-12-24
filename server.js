require('dotenv').config();
const http = require('http');

const schedule = require('node-schedule');

// Database
const { connectDB, sequelize } = require('./db');
const associateModels = require('./models/associateModels');

// Server
const api = require('./api');
const jobs = require('./utils/jobs');
const Socket = require('./Socket');
const Sockets = require('./Sockets');

// Utils
const initApp = require('./utils/init');
const { stopHealthMonitor } = require('./utils/healthMonitor');
const Logger = require('./utils/Logger');
const logger = new Logger();

const startServer = async (port = process.env.PORT || 5005) => {
  // Init app (fails closed if PASSWORD is missing or uses a stock default)
  await initApp();
  await connectDB();
  await associateModels();
  await jobs();

  // Create server for Express API and WebSockets
  const server = http.createServer();
  server.on('request', api);

  // Register weatherSocket
  const weatherSocket = new Socket(server);
  Sockets.registerSocket('weather', weatherSocket);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.removeListener('error', reject);
      const boundPort = server.address()?.port || port;
      logger.log(
        `Server is running on port ${boundPort} in ${process.env.NODE_ENV} mode`
      );
      resolve();
    });
  });

  return server;
};

const stopServer = async (server) => {
  stopHealthMonitor();

  try {
    await schedule.gracefulShutdown();
  } catch {}

  for (const entry of Sockets.getAllSockets()) {
    try {
      entry.socket?.webSocketServer?.close();
    } catch {}
  }

  if (server && server.listening) {
    await new Promise((resolve) => server.close(resolve));
  }

  try {
    await sequelize.close();
  } catch {}
};

if (require.main === module) {
  startServer()
    .then((server) => {
      const shutdown = async (signal) => {
        logger.log(`Received ${signal}, shutting down gracefully`);
        await stopServer(server);
        process.exit(0);
      };

      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    })
    .catch((err) => {
      logger.log(`Startup failed: ${err.message}`, 'ERROR');
      process.exit(1);
    });
}

module.exports = { startServer, stopServer };
