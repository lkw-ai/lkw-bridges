/**
 * AMQP bridge core: subscribe to queues, route messages to LKW workflows.
 *
 * Uses @lkw-bridges/core for the LKW HTTP client, dedup, logger, shutdown —
 * this file owns ONLY AMQP-specific logic (channel setup, ack/nack, DLQ).
 */
import amqpcm from 'amqp-connection-manager';
import type { ChannelWrapper } from 'amqp-connection-manager';
import type { ConsumeMessage, Channel } from 'amqplib';
import type { Logger, LkwClient, DedupService } from '@lkw-bridges/core';
import type { AmqpBridgeConfig, QueueConfig } from './config.js';

export class AmqpBridge {
  private readonly channels = new Map<string, ChannelWrapper>();

  constructor(
    private readonly config: AmqpBridgeConfig,
    private readonly lkw: LkwClient,
    private readonly dedup: DedupService,
    private readonly logger: Logger,
  ) {}

  async start(): Promise<void> {
    const conn = amqpcm.connect([this.config.amqp.url], {
      heartbeatIntervalInSeconds: this.config.amqp.heartbeatSeconds,
      connectionOptions: { clientProperties: { connection_name: this.config.amqp.clientName } },
    });

    conn.on('connect', () => this.logger.info('AMQP connected'));
    conn.on('disconnect', ({ err }) => this.logger.warn({ err }, 'AMQP disconnected'));

    for (const queue of this.config.queues) {
      const wrapper = conn.createChannel({
        json: false,
        setup: (ch: Channel) => this.setupQueue(ch, queue),
      });
      this.channels.set(queue.name, wrapper);
    }

    this.logger.info({ queues: this.config.queues.map((q) => q.name) }, 'Bridge started');
  }

  private async setupQueue(ch: Channel, queue: QueueConfig): Promise<void> {
    // DLX/DLQ pair when requeueOnFailure is false (so failed messages don't disappear)
    let queueArgs: Record<string, string> | undefined;
    if (!queue.requeueOnFailure) {
      const dlx = `${queue.name}.dlx`;
      const dlq = `${queue.name}.dlq`;
      await ch.assertExchange(dlx, 'direct', { durable: true });
      await ch.assertQueue(dlq, { durable: true });
      await ch.bindQueue(dlq, dlx, queue.name);
      queueArgs = {
        'x-dead-letter-exchange': dlx,
        'x-dead-letter-routing-key': queue.name,
      };
    }

    await ch.assertQueue(queue.name, { durable: true, arguments: queueArgs });
    await ch.prefetch(queue.prefetch);

    await ch.consume(queue.name, (msg) => {
      if (!msg) return;
      this.handleMessage(ch, queue, msg).catch((err) => {
        this.logger.error({ err, queue: queue.name }, 'Unhandled consume error');
        try {
          ch.nack(msg, false, queue.requeueOnFailure);
        } catch {
          /* channel may have closed */
        }
      });
    });
  }

  private async handleMessage(ch: Channel, queue: QueueConfig, msg: ConsumeMessage): Promise<void> {
    const messageId = msg.properties.messageId;
    const routingKey = msg.fields.routingKey;
    const workflowId = this.resolveWorkflowId(queue, routingKey);

    // Idempotency check (claim-on-success)
    if (await this.dedup.isDuplicate(workflowId, messageId)) {
      this.logger.debug({ workflowId, messageId, queue: queue.name }, 'Duplicate skipped');
      ch.ack(msg);
      return;
    }

    // Parse body
    const raw = msg.content.toString('utf-8');
    let body: unknown = raw;
    try {
      body = JSON.parse(raw);
    } catch {
      /* keep raw string when not JSON */
    }

    const payload = {
      body,
      headers: msg.properties.headers ?? {},
      amqp: {
        queue: queue.name,
        exchange: msg.fields.exchange,
        routingKey,
        redelivered: msg.fields.redelivered,
        messageId,
      },
      timestamp: new Date().toISOString(),
    };

    const result = await this.lkw.triggerWorkflow(workflowId, payload);

    if (result.success) {
      await this.dedup.markProcessed(workflowId, messageId, queue.dedupTtlSeconds);
      ch.ack(msg);
      this.logger.info({ workflowId, queue: queue.name, status: result.status }, 'Triggered');
      return;
    }

    // Permanent failure → NACK without requeue (DLQ if configured)
    if (!result.retryable) {
      ch.nack(msg, false, false);
      this.logger.warn({ workflowId, status: result.status }, 'Permanent failure → DLQ');
      return;
    }

    // Retryable failure → NACK with requeue policy from config
    ch.nack(msg, false, queue.requeueOnFailure);
    this.logger.warn(
      { workflowId, status: result.status, requeued: queue.requeueOnFailure },
      'Retryable failure',
    );
  }

  private resolveWorkflowId(queue: QueueConfig, routingKey: string): string {
    if (queue.routingMap && queue.routingMap[routingKey]) {
      return queue.routingMap[routingKey];
    }
    return queue.workflowId;
  }

  async stop(): Promise<void> {
    for (const ch of this.channels.values()) {
      await ch.close().catch(() => {});
    }
    this.channels.clear();
    this.logger.info('Bridge stopped');
  }
}
