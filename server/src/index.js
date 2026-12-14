import { createServer, parseOrigins } from './app.js';

const port = Number(process.env.PORT) || 3001;
const origins = parseOrigins(process.env.CLIENT_ORIGIN);
const { server, close } = createServer({ origins });

server.listen(port, '0.0.0.0', () => {
  console.log(`Skeletons: Last Stand server on port ${port}`);
  console.log(`Allowed origins: ${origins.join(', ')}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    close().then(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
