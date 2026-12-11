import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveServerListenOptions, shouldServeStaticDist } from './serverConfig.ts';

test('uses DEFAULT_APP_PORT (3000) when running behind AI Studio nginx on PORT=NGINX_PORT=8080', () => {
  const env = { PORT: '8080', NGINX_PORT: '8080', DEFAULT_APP_PORT: '3000', NODE_ENV: 'development', K_SERVICE: 'ais-dev-test' };
  assert.deepEqual(resolveServerListenOptions(['node', 'server.ts'], env), { port: 3000, host: '0.0.0.0' });
  assert.equal(shouldServeStaticDist(env, true), false);
});

test('supports --port=3000, --port 3000, -p 3001, and --host=127.0.0.1 CLI flags', () => {
  assert.deepEqual(
    resolveServerListenOptions(['node', 'server.ts', '--port=3000', '--host=127.0.0.1'], { PORT: '8080' }),
    { port: 3000, host: '127.0.0.1' }
  );
  assert.deepEqual(
    resolveServerListenOptions(['node', 'server.ts', '--port', '3005', '--host', '0.0.0.0'], { PORT: '8080' }),
    { port: 3005, host: '0.0.0.0' }
  );
  assert.deepEqual(
    resolveServerListenOptions(['node', 'server.ts', '-p', '3001'], { PORT: '8080' }),
    { port: 3001, host: '0.0.0.0' }
  );
});

test('binds 0.0.0.0:PORT and serves static dist on standalone Cloud Run even if NODE_ENV=development or HOST=127.0.0.1', () => {
  const prodEnv = { PORT: '8080', K_SERVICE: 'ais-pre-prod' };
  assert.deepEqual(resolveServerListenOptions(['node', 'server.ts'], prodEnv), { port: 8080, host: '0.0.0.0' });
  assert.equal(shouldServeStaticDist(prodEnv, true), true);

  const misconfiguredCloudRunEnv = { PORT: '8080', HOST: '127.0.0.1', NODE_ENV: 'development', K_SERVICE: 'ais-pre-prod' };
  assert.deepEqual(resolveServerListenOptions(['node', 'server.ts'], misconfiguredCloudRunEnv), { port: 8080, host: '0.0.0.0' });
  assert.equal(shouldServeStaticDist(misconfiguredCloudRunEnv, true), true);
  assert.equal(shouldServeStaticDist(misconfiguredCloudRunEnv, false), false);
  const npmStartCloudRunEnv = {
    PORT: '8080',
    NGINX_PORT: '8080',
    DEFAULT_APP_PORT: '3000',
    HOST: '127.0.0.1',
    NODE_ENV: 'development',
    npm_lifecycle_event: 'start',
    K_SERVICE: 'ais-pre-prod',
  };
  assert.deepEqual(resolveServerListenOptions(['node', 'server.ts'], npmStartCloudRunEnv), { port: 8080, host: '0.0.0.0' });
  assert.equal(shouldServeStaticDist(npmStartCloudRunEnv, true), true);
});

test('preserves local HOST=127.0.0.1 and PORT overrides outside Cloud Run and defaults to 0.0.0.0:3000', () => {
  assert.deepEqual(resolveServerListenOptions(['node', 'server.ts'], { PORT: '4123', HOST: '127.0.0.1' }), { port: 4123, host: '127.0.0.1' });
  assert.deepEqual(resolveServerListenOptions(['node', 'server.ts'], {}), { port: 3000, host: '0.0.0.0' });
  assert.equal(shouldServeStaticDist({ npm_lifecycle_event: 'start' }, true), true);
  assert.equal(shouldServeStaticDist({ npm_lifecycle_event: 'dev' }, true), false);
});
