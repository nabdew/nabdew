import { Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import { CurrentIdentity } from '../../framework/current-identity.decorator';
import type { Identity } from '../../framework/contracts';
import { SessionGuard } from '../../framework/auth.guard';
import { UpdateProfileDto } from './users.dto';
import { UsersService } from './users.service';

/**
 * Merchant-facing account routes, authenticated by the Better Auth session.
 *
 * Platform administration lives in AdminUsersController under /admin/users and
 * requires an MFA-verified admin session. A merchant session — including one
 * whose legacy `role` column says "admin" — cannot reach it.
 */
@Controller('users')
@UseGuards(SessionGuard)
export class UsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentIdentity() identity: Identity) {
    return this.users.findById(identity.userId);
  }

  @Patch('me')
  updateMe(@CurrentIdentity() identity: Identity, @Body() body: UpdateProfileDto) {
    return this.users.updateProfile(identity.userId, body);
  }
}
