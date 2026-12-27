import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DomainEvents, TenantRegisteredEvent, TenantStatusChangedEvent } from '../domain-events';
import { TENANT_JOBS_QUEUE } from '../constants';
import { enqueueSafe } from './queue.helper';

@Injectable()
export class TenantLifecycleListener {
  private readonly logger = new Logger(TenantLifecycleListener.name);

  constructor(@InjectQueue(TENANT_JOBS_QUEUE) private readonly queue: Queue) {}

  @OnEvent(DomainEvents.TenantRegistered)
  async onRegistered(e: TenantRegisteredEvent) {
    await enqueueSafe(this.queue, this.logger, 'send-tenant-invite', e, { attempts: 3, backoff: { type: 'exponential', delay: 5000 } });
  }

  @OnEvent(DomainEvents.TenantActivated)
  async onActivated(e: TenantStatusChangedEvent) {
    if (e.isFirstActivation) {
      await enqueueSafe(this.queue, this.logger, 'provision-tenant-defaults', e, { attempts: 3, backoff: { type: 'exponential', delay: 5000 } });
    }
    await enqueueSafe(this.queue, this.logger, 'send-tenant-notification', { type: 'activated', ...e });
  }

  @OnEvent(DomainEvents.TenantReactivated)
  async onReactivated(e: TenantStatusChangedEvent) {
    await enqueueSafe(this.queue, this.logger, 'send-tenant-notification', { type: 'reactivated', ...e });
  }

  @OnEvent(DomainEvents.TenantSuspended)
  async onSuspended(e: TenantStatusChangedEvent) {
    await enqueueSafe(this.queue, this.logger, 'revoke-tenant-sessions', { tenantId: e.tenantId, reason: e.reason }, { attempts: 5, backoff: { type: 'exponential', delay: 2000 } });
    await enqueueSafe(this.queue, this.logger, 'send-tenant-notification', { type: 'suspended', ...e });
  }

  @OnEvent(DomainEvents.TenantDeactivated)
  async onDeactivated(e: TenantStatusChangedEvent) {
    await enqueueSafe(this.queue, this.logger, 'revoke-tenant-sessions', { tenantId: e.tenantId, reason: e.reason }, { attempts: 5, backoff: { type: 'exponential', delay: 2000 } });
    await enqueueSafe(this.queue, this.logger, 'apply-data-handling-policy', { tenantId: e.tenantId, policy: e.dataHandlingPolicy }, { attempts: 5, backoff: { type: 'exponential', delay: 10000 } });
    await enqueueSafe(this.queue, this.logger, 'send-tenant-notification', { type: 'deactivated', ...e });
    this.logger.log(`Deactivation jobs queued for tenant ${e.tenantId}`);
  }
}
