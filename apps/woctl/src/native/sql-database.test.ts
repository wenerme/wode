import { it } from 'vitest';
import { cancellationFixture, clickHouseFixture, dialectFixture, mysqlConcurrentCancellationFixture, mysqlFixture, mysqlHandshakeCancellationFixture, mysqlHardeningFixture } from './sql-database.fixture';

it('pins SQL providers, aliases and typed ClickHouse syntax', dialectFixture);
it('binds MySQL values and isolates read-only transactions from writes', mysqlFixture);
it('handles MySQL ER_UNSUPPORTED_PS fallback, error events, and safe parameter binding', mysqlHardeningFixture);
it.each(['abort', 'close', 'timeout'] as const)('discards the MySQL connection on %s', cancellationFixture);
it.each(['abort', 'close', 'timeout'] as const)('terminates a stalled MySQL greeting socket on %s', mysqlHandshakeCancellationFixture);
it('bounds concurrent MySQL connections and does not cancel another caller', mysqlConcurrentCancellationFixture);
it('uses the ClickHouse HTTP client with read-only settings and typed parameters', clickHouseFixture);
