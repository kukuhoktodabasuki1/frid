import { Module } from '@nestjs/common';
import { OrgConfigController } from './org-config.controller';
import { OrgConfigService } from './org-config.service';
import { OrganizationModule } from '../organization/organization.module';
import { BranchesModule } from '../branches/branches.module';

@Module({
  imports: [OrganizationModule, BranchesModule],
  controllers: [OrgConfigController],
  providers: [OrgConfigService],
})
export class OrgConfigModule {}
