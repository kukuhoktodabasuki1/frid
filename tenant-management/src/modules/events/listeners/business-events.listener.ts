import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { BusinessDomainEvent, DomainEvents } from '../domain-events';
import { TENANT_JOBS_QUEUE } from '../constants';
import { enqueueSafe } from './queue.helper';

/**
 * Dispatches PRD 5.3–5.7 business domain events to the tenant-jobs BullMQ queue.
 * Queue failures are logged (never crash the request) so the API remains usable
 * when Redis is unavailable in local development.
 */
@Injectable()
export class BusinessEventsListener {
  private readonly logger = new Logger(BusinessEventsListener.name);

  constructor(@InjectQueue(TENANT_JOBS_QUEUE) private readonly queue: Queue) {}

  @OnEvent(DomainEvents.LeadCreated)
  onLeadCreated(e: BusinessDomainEvent) { return this.enqueue('lead-created', e); }

  @OnEvent(DomainEvents.LeadStatusChanged)
  onLeadStatusChanged(e: BusinessDomainEvent) { return this.enqueue('lead-status-changed', e); }

  @OnEvent(DomainEvents.LeadConverted)
  onLeadConverted(e: BusinessDomainEvent) { return this.enqueue('lead-converted', e); }

  @OnEvent(DomainEvents.StudentRegistered)
  onStudentRegistered(e: BusinessDomainEvent) { return this.enqueue('student-registered', e); }

  @OnEvent(DomainEvents.StudentStatusChanged)
  onStudentStatusChanged(e: BusinessDomainEvent) { return this.enqueue('student-status-changed', e); }

  @OnEvent(DomainEvents.CurriculumVersionPublished)
  onCurriculumVersionPublished(e: BusinessDomainEvent) { return this.enqueue('curriculum-version-published', e); }

  @OnEvent(DomainEvents.ProgramCreated)
  onProgramCreated(e: BusinessDomainEvent) { return this.enqueue('program-created', e); }

  @OnEvent(DomainEvents.PackageVersionPublished)
  onPackageVersionPublished(e: BusinessDomainEvent) { return this.enqueue('package-version-published', e); }

  @OnEvent(DomainEvents.EnrollmentCreated)
  onEnrollmentCreated(e: BusinessDomainEvent) { return this.enqueue('enrollment-created', e); }

  @OnEvent(DomainEvents.EnrollmentActivated)
  onEnrollmentActivated(e: BusinessDomainEvent) { return this.enqueue('enrollment-activated', e); }

  @OnEvent(DomainEvents.EnrollmentStatusChanged)
  onEnrollmentStatusChanged(e: BusinessDomainEvent) { return this.enqueue('enrollment-status-changed', e); }

  @OnEvent(DomainEvents.EnrollmentInvoiceRequired)
  onEnrollmentInvoiceRequired(e: BusinessDomainEvent) { return this.enqueue('enrollment-invoice-required', e); }

  private async enqueue(jobName: string, payload: BusinessDomainEvent) {
    await enqueueSafe(this.queue, this.logger, jobName, payload, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 1000,
    });
  }
}
