/**
 * AMQP-specific config — extends BaseConfigSchema from @lkw-bridges/core
 * with the `amqp` section and the per-queue subscription list.
 */
import { z } from 'zod';
import { BaseConfigSchema } from '@lkw-bridges/core';

export const QueueConfigSchema = z.object({
  /** AMQP queue name to subscribe to (must exist or be auto-declared by broker). */
  name: z.string().min(1),
  /** LKW workflow ID that fires when a message arrives. */
  workflowId: z.string().min(1),
  /** Per-queue prefetch (default 1 — keep low to avoid memory pressure). */
  prefetch: z.number().int().positive().default(1),
  /** When false, NACK without requeue routes failures to DLX/DLQ. Default false. */
  requeueOnFailure: z.boolean().default(false),
  /**
   * Idempotency TTL (seconds): bridge tracks messageId in Redis and skips
   * duplicates within this window. Set 0 to disable dedup for this queue.
   */
  dedupTtlSeconds: z.number().int().nonnegative().default(24 * 60 * 60),
  /**
   * Route AMQP messages to different workflows based on routing key.
   * When set, takes precedence over `workflowId`.
   */
  routingMap: z.record(z.string()).optional(),
});

export const AmqpConnectionSchema = z.object({
  /** amqp:// or amqps:// connection string. */
  url: z.string().refine(
    (v) => v.startsWith('amqp://') || v.startsWith('amqps://'),
    { message: 'amqp.url must start with amqp:// or amqps://' },
  ),
  /** Heartbeat seconds (default 30). */
  heartbeatSeconds: z.number().int().positive().default(30),
  /** Optional client name shown in the broker's management UI. */
  clientName: z.string().default('lkw-bridge-amqp'),
});

export const AmqpBridgeConfigSchema = BaseConfigSchema.extend({
  amqp: AmqpConnectionSchema,
  queues: z.array(QueueConfigSchema).min(1),
});

export type AmqpBridgeConfig = z.infer<typeof AmqpBridgeConfigSchema>;
export type QueueConfig = z.infer<typeof QueueConfigSchema>;
