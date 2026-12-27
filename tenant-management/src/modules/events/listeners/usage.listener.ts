import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DomainEvents, UsageThresholdBreachedEvent } from '../domain-events';
import { TENANT_JOBS_QUEUE } from '../constants';
import { enqueueSafe } from './queue.helper';

@Injectable()
export class UsageListener {
  private readonly logger = new Logger(UsageListener.name);

  constructor(@InjectQueue(TENANT_JOBS_QUEUE) private readonly queue: Queue) {}

  @OnEvent(DomainEvents.UsageThresholdBreached)
  async onThreshold(e: UsageThresholdBreachedEvent) {
    await enqueueSafe(this.queue, this.logger, 'send-usage-alert', e, { attempts: 5, backoff: { type: 'exponential', delay: 3000 } });
  }
}
