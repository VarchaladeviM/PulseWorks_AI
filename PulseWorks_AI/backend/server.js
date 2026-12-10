require('dotenv').config();

const http = require('http');
const connectDB = require('./config/db');
const createApp = require('./app');
const initializeSocket = require('./socket/socket');

const PORT = process.env.PORT || 5000;

const app = createApp();
const server = http.createServer(app);
const io = initializeSocket(server);
app.set('io', io);

if (require.main === module) {
  connectDB()
    .then(() => {
      server.listen(PORT, () => {
        console.log(`PulseWorks API running at http://localhost:${PORT}`);
        console.log('Socket.io server initialized');
      });
    })
    .catch((error) => {
      console.error('Server startup failed:', error.message);
      process.exit(1);
    });
}

module.exports = { app, server, io };
