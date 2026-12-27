import { Module } from '@nestjs/common';
import { UsageController } from './usage.controller';
import { UsageIngestController } from './usage-ingest.controller';
import { UsageService } from './usage.service';
import { UsageAlertsService } from './usage-alerts.service';

@Module({
  controllers: [UsageController, UsageIngestController],
  providers: [UsageService, UsageAlertsService],
  exports: [UsageService],
})
export class UsageModule {}
