import { Module } from '@nestjs/common';
import { AdminSessionGuard } from '../../framework/admin-session.guard';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  controllers: [UsersController],
  providers: [UsersService, AdminSessionGuard]
})
export class UsersModule {}
