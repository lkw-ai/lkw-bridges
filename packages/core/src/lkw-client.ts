/**
 * HTTP client for the LKW platform trigger endpoint.
 *
 * Posts to POST /workflows/trigger/:workflowId with `X-API-Key` header.
 * Treats 2xx as success, 4xx as permanent (DLQ-bound), 5xx + network as
 * retryable.
 *
 * Shared by every bridge — keeps retry/error semantics consistent across
 * protocols.
 */
import type { Logger } from 'pino';

export interface TriggerResponse {
  success: boolean;
  status: number;
  body: unknown;
  /** True if the failure is retryable (network error / 5xx / timeout). */
  retryable: boolean;
}

export class LkwClient {
  constructor(
    private readonly apiBaseUrl: string,
    private readonly apiKey: string,
    private readonly requestTimeoutMs: number,
    private readonly logger: Logger,
  ) {}

  async triggerWorkflow(workflowId: string, payload: unknown): Promise<TriggerResponse> {
    const url = `${this.apiBaseUrl}/workflows/trigger/${workflowId}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': this.apiKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const body = await res.json().catch(() => ({}));

      if (res.ok) return { success: true, status: res.status, body, retryable: false };

      // 4xx → permanent failure (bad payload or auth — retry won't help)
      if (res.status >= 400 && res.status < 500) {
        this.logger.warn({ workflowId, status: res.status, body }, 'Trigger rejected by LKW (permanent)');
        return { success: false, status: res.status, body, retryable: false };
      }

      // 5xx → retryable
      this.logger.warn({ workflowId, status: res.status, body }, 'Trigger failed at LKW (retryable)');
      return { success: false, status: res.status, body, retryable: true };
    } catch (err) {
      const isAbort = (err as Error)?.name === 'AbortError';
      this.logger.warn({ err, workflowId, isAbort }, 'Trigger network error (retryable)');
      return { success: false, status: 0, body: { error: String(err) }, retryable: true };
    } finally {
      clearTimeout(timer);
    }
  }
}
