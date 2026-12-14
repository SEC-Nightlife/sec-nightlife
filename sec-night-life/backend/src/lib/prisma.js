import { PrismaClient } from '@prisma/client';
import { Pool, neonConfig } from '@neondatabase/serverless';
import { PrismaNeon } from '@prisma/adapter-neon';
import ws from 'ws';
import { isClosedConnectionError } from './closedConnectionError.js';

export { isClosedConnectionError };

const log =
  process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'];

/** Reads are safe to run again after Neon/pgbouncer drops an idle pooled connection. */
const RETRYABLE_READS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);

function withConnectionRetry(client) {
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ operation, args, query }) {
          try {
            return await query(args);
          } catch (err) {
            if (!RETRYABLE_READS.has(operation) || !isClosedConnectionError(err)) throw err;
            return query(args);
          }
        },
      },
    },
  });
}

/**
 * Default: standard PrismaClient (library engine) with DATABASE_URL.
 * Neon pooled URLs work with this in Node and typical serverless Node runtimes.
 *
 * Set USE_NEON_DRIVER_ADAPTER=true only if you need @prisma/adapter-neon; then you must
 * NOT set PRISMA_CLIENT_ENGINE_TYPE=binary (driver adapters require the library engine).
 */
function createPrisma() {
  let client;
  if (process.env.USE_NEON_DRIVER_ADAPTER === 'true') {
    neonConfig.webSocketConstructor = ws;
    const connectionString = process.env.DATABASE_URL;
    const pool = new Pool({ connectionString });
    const adapter = new PrismaNeon(pool);
    client = new PrismaClient({ adapter, log });
  } else {
    client = new PrismaClient({ log });
  }
  return withConnectionRetry(client);
}

const globalForPrisma = globalThis;

export const prisma = globalForPrisma.prisma ?? createPrisma();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
} else {
  globalForPrisma.prisma = prisma;
}
