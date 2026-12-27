import { Logger } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';

/** Enqueue without crashing the API when Redis is unavailable (local dev). */
export async function enqueueSafe(
  queue: Queue,
  logger: Logger,
  name: string,
  data: unknown,
  opts?: JobsOptions,
): Promise<void> {
  try {
    await queue.add(name, data as any, opts);
  } catch (err: any) {
    logger.warn(`Failed to enqueue ${name}: ${err?.message ?? err}`);
  }
}
