import test from 'node:test';
import assert from 'node:assert/strict';
import { isClosedConnectionError } from './closedConnectionError.js';

test('isClosedConnectionError matches Neon dropping an idle pooled connection', () => {
  assert.equal(
    isClosedConnectionError({
      code: 'P1017',
      message: 'Server has closed the connection.',
    }),
    true,
  );
  assert.equal(
    isClosedConnectionError(
      new Error("Invalid `prisma.inAppNotification.findFirst()` invocation:\n\nServer has closed the connection."),
    ),
    true,
  );
});

test('isClosedConnectionError ignores query and validation failures', () => {
  assert.equal(isClosedConnectionError({ code: 'P2025', message: 'Record not found' }), false);
  assert.equal(isClosedConnectionError(new Error('Unique constraint failed')), false);
  assert.equal(isClosedConnectionError(null), false);
});
