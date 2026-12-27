import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { BullModule } from '@nestjs/bullmq';
import { TenantLifecycleListener } from './listeners/tenant-lifecycle.listener';
import { SubscriptionListener } from './listeners/subscription.listener';
import { UsageListener } from './listeners/usage.listener';
import { BusinessEventsListener } from './listeners/business-events.listener';
import { TenantJobsProcessor } from './processors/tenant-jobs.processor';
import { TENANT_JOBS_QUEUE } from './constants';

export { TENANT_JOBS_QUEUE } from './constants';

@Module({
  imports: [
    EventEmitterModule.forRoot({ wildcard: false }),
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST ?? '127.0.0.1',
        port: Number(process.env.REDIS_PORT ?? 6379),
      },
    }),
    BullModule.registerQueue({ name: TENANT_JOBS_QUEUE }),
  ],
  providers: [TenantLifecycleListener, SubscriptionListener, UsageListener, BusinessEventsListener, TenantJobsProcessor],
  exports: [BullModule],
})
export class EventsModule {}
