/**
 * Wire SIGTERM/SIGINT to call cleanup callbacks and exit cleanly.
 * Each bridge package calls registerShutdown() in its entrypoint.
 */
import type { Logger } from 'pino';

export type ShutdownCallback = () => Promise<void> | void;

export function registerShutdown(logger: Logger, callbacks: ShutdownCallback[]): void {
  const run = async (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    for (const cb of callbacks) {
      try {
        await cb();
      } catch (err) {
        logger.warn({ err }, 'Shutdown callback failed');
      }
    }
    process.exit(0);
  };
  process.on('SIGTERM', () => void run('SIGTERM'));
  process.on('SIGINT', () => void run('SIGINT'));
}
