import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { UsageService } from './usage.service';
import { IngestUsageDto } from './dto/ingest-usage.dto';
import { ServiceTokenGuard } from '../../common/guards/service-token.guard';

@Controller('internal/tenants/:tenantId/usage')
@UseGuards(ServiceTokenGuard)
export class UsageIngestController {
  constructor(private readonly usage: UsageService) {}

  @Post('ingest')
  ingest(@Param('tenantId') tenantId: string, @Body() dto: IngestUsageDto) {
    return this.usage.ingest(tenantId, dto, { actorType: 'SYSTEM' });
  }
}
