import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AuditModule } from './modules/audit/audit.module';
import { IdempotencyModule } from './modules/idempotency/idempotency.module';
import { EventsModule } from './modules/events/events.module';
import { AuthModule } from './modules/auth/auth.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { TenantConfigModule } from './modules/tenant-config/tenant-config.module';
import { UsageModule } from './modules/usage/usage.module';
import { OrganizationModule } from './modules/organization/organization.module';
import { BranchesModule } from './modules/branches/branches.module';
import { ClassroomsModule } from './modules/classrooms/classrooms.module';
import { OrgConfigModule } from './modules/org-config/org-config.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    AuditModule, // global
    IdempotencyModule, // global
    EventsModule,
    TenantsModule,
    SubscriptionsModule,
    TenantConfigModule,
    UsageModule,
    OrganizationModule,
    BranchesModule,
    ClassroomsModule,
    OrgConfigModule,
  ],
})
export class AppModule {}
