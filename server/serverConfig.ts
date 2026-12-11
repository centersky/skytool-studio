export interface ServerListenOptions {
  port: number;
  host: string;
}

function readCliArg(argv: string[], flag: string): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === flag && i + 1 < argv.length) return argv[i + 1];
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
  }
  return undefined;
}

function parsePort(value?: string): number {
  if (!value) return 0;
  const num = Number(value);
  return Number.isInteger(num) && num > 0 && num <= 65535 ? num : 0;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

/**
 * Resolves the host and port the Express server should bind to across:
 * - AI Studio dev/preview containers (where nginx already owns PORT=NGINX_PORT=8080
 *   and proxies traffic to DEFAULT_APP_PORT=3000),
 * - standalone Cloud Run deployments (where PORT=8080 on 0.0.0.0 is owned directly by Node),
 * - explicit CLI overrides (--port 3000, --port=3000, -p 3000, --host ...),
 * - local development defaults (0.0.0.0:3000).
 */
export function resolveServerListenOptions(
  argv: string[] = process.argv,
  env: NodeJS.ProcessEnv = process.env
): ServerListenOptions {
  const cliPort = parsePort(readCliArg(argv, '--port') ?? readCliArg(argv, '-p'));
  const cliHost = readCliArg(argv, '--host')?.trim();
  const nginxPort = parsePort(env.NGINX_PORT);
  const defaultAppPort = parsePort(env.DEFAULT_APP_PORT);
  const envPort = parsePort(env.PORT);

  const behindNginxProxy =
    env.npm_lifecycle_event !== 'start' &&
    env.NODE_ENV !== 'production' &&
    Boolean(nginxPort && defaultAppPort && envPort === nginxPort);
  const standaloneCloudRun =
    env.npm_lifecycle_event === 'start' ||
    (Boolean(env.K_SERVICE) && !behindNginxProxy);

  const port =
    cliPort ||
    (behindNginxProxy ? defaultAppPort : 0) ||
    envPort ||
    defaultAppPort ||
    3000;

  const rawEnvHost = env.HOST?.trim();
  const envHost =
    standaloneCloudRun && rawEnvHost && LOOPBACK_HOSTS.has(rawEnvHost.toLowerCase())
      ? undefined
      : rawEnvHost;

  const host = cliHost || envHost || '0.0.0.0';
  return { port, host };
}

/**
 * Serves prebuilt static files from dist/ in production, npm start, or standalone Cloud Run,
 * while keeping Vite dev middleware active in AI Studio dev containers (npm run dev / NODE_ENV=development behind nginx).
 */
export function shouldServeStaticDist(
  env: NodeJS.ProcessEnv = process.env,
  hasDistBuild = false
): boolean {
  if (env.NODE_ENV === 'production') return true;
  if (!hasDistBuild) return false;
  if (env.npm_lifecycle_event === 'start') return true;
  if (env.NODE_ENV !== 'development' && Boolean(env.K_SERVICE)) return true;
  if (Boolean(env.K_SERVICE) && !parsePort(env.NGINX_PORT)) return true;
  return false;
}
