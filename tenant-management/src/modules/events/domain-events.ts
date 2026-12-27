export const DomainEvents = {
  TenantRegistered: 'tenant.registered',
  TenantActivated: 'tenant.activated',
  TenantReactivated: 'tenant.reactivated',
  TenantSuspended: 'tenant.suspended',
  TenantDeactivated: 'tenant.deactivated',
  SubscriptionChanged: 'subscription.changed',
  TenantConfigChanged: 'tenant.config.changed',
  UsageThresholdBreached: 'usage.threshold_breached',
  LeadCreated: 'lead.created',
  LeadStatusChanged: 'lead.status_changed',
  LeadConverted: 'lead.converted',
  StudentRegistered: 'student.registered',
  StudentStatusChanged: 'student.status_changed',
  CurriculumVersionPublished: 'curriculum.version_published',
  ProgramCreated: 'program.created',
  PackageVersionPublished: 'package.version_published',
  EnrollmentCreated: 'enrollment.created',
  EnrollmentActivated: 'enrollment.activated',
  EnrollmentStatusChanged: 'enrollment.status_changed',
  EnrollmentInvoiceRequired: 'enrollment.invoice_required',
} as const;

export type DomainEventName = (typeof DomainEvents)[keyof typeof DomainEvents];

export type TenantRegisteredEvent = {
  tenantId: string;
  actorId?: string;
  primaryAdminEmail: string;
};

export type TenantStatusChangedEvent = {
  tenantId: string;
  actorId?: string;
  fromStatus: string;
  toStatus: string;
  reason?: string | null;
  isFirstActivation?: boolean;
  dataHandlingPolicy?: string | null;
};

export type SubscriptionChangedEvent = {
  tenantId: string;
  actorId?: string;
  action: string;
  subscriptionId: string;
  planId: string;
  effectiveLimits: unknown;
};

export type TenantConfigChangedEvent = {
  tenantId: string;
  actorId?: string;
  keys: string[];
};

export type UsageThresholdBreachedEvent = {
  tenantId: string;
  metricKey: string;
  thresholdPercent: number;
  usedValue: number;
  limitValue: number;
  periodStart: Date;
  periodEnd: Date;
};

export type BusinessDomainEvent = {
  tenantId: string;
  actorId?: string | null;
  entityId: string;
  [key: string]: unknown;
};
