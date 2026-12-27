import { Module } from '@nestjs/common';
import { BranchesController } from './branches.controller';
import { BranchesService } from './branches.service';
import { BranchStaffController } from './branch-staff.controller';
import { BranchStaffService } from './branch-staff.service';
import { OrganizationModule } from '../organization/organization.module';
import { BranchScopeGuard } from '../../common/guards/branch-scope.guard';

@Module({
  imports: [OrganizationModule],
  controllers: [BranchesController, BranchStaffController],
  providers: [BranchesService, BranchStaffService, BranchScopeGuard],
  exports: [BranchesService, BranchStaffService],
})
export class BranchesModule {}
