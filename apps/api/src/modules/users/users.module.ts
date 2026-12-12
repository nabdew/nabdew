import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { AdminUsersController } from './admin-users.controller';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AdminAuthModule],
  controllers: [UsersController, AdminUsersController],
  providers: [UsersService]
})
export class UsersModule {}
