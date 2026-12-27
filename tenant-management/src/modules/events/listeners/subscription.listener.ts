import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DomainEvents, SubscriptionChangedEvent } from '../domain-events';
import { TENANT_JOBS_QUEUE } from '../constants';
import { enqueueSafe } from './queue.helper';

@Injectable()
export class SubscriptionListener {
  private readonly logger = new Logger(SubscriptionListener.name);

  constructor(@InjectQueue(TENANT_JOBS_QUEUE) private readonly queue: Queue) {}

  @OnEvent(DomainEvents.SubscriptionChanged)
  async onChanged(e: SubscriptionChangedEvent) {
    await enqueueSafe(this.queue, this.logger, 'sync-entitlements', e, { attempts: 5, backoff: { type: 'exponential', delay: 2000 } });
    await enqueueSafe(this.queue, this.logger, 'send-tenant-notification', { type: 'subscription_changed', ...e });
  }
}
