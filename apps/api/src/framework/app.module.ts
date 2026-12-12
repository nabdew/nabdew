import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../modules/admin-auth/admin-auth.module';
import { HealthModule } from '../modules/health/health.module';
import { UsersModule } from '../modules/users/users.module';

@Module({
  imports: [HealthModule, AdminAuthModule, UsersModule]
})
export class AppModule {}
