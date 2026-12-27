import { Module } from '@nestjs/common';
import { ClassroomsController } from './classrooms.controller';
import { ClassroomsService } from './classrooms.service';
import { BranchesModule } from '../branches/branches.module';
import { BranchScopeGuard } from '../../common/guards/branch-scope.guard';

@Module({
  imports: [BranchesModule],
  controllers: [ClassroomsController],
  providers: [ClassroomsService, BranchScopeGuard],
  exports: [ClassroomsService],
})
export class ClassroomsModule {}
