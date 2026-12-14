/**
 * Neon suspends idle computes and PgBouncer closes stale sockets. The next query
 * then fails once with Prisma P1017 ("Server has closed the connection").
 */
export function isClosedConnectionError(err) {
  const code = err?.code;
  if (code === 'P1017' || code === 'P1001' || code === 'P1011') return true;
  const msg = String(err?.message || '');
  return (
    msg.includes('Server has closed the connection') ||
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('ECONNRESET') ||
    msg.includes("Can't reach database server")
  );
}
