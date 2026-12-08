import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { AdminSessionGuard } from '../../framework/admin-session.guard';
import { CurrentIdentity } from '../../framework/current-identity.decorator';
import type { Identity } from '../../framework/contracts';
import { SessionGuard } from '../../framework/auth.guard';
import { AdminUpdateUserDto, ListUsersQueryDto, UpdateProfileDto } from './users.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentIdentity() identity: Identity) {
    return this.users.findById(identity.userId);
  }

  @Patch('me')
  @UseGuards(SessionGuard)
  updateMe(@CurrentIdentity() identity: Identity, @Body() body: UpdateProfileDto) {
    return this.users.updateProfile(identity.userId, body);
  }

  @Get('stats')
  @UseGuards(AdminSessionGuard)
  stats() {
    return this.users.stats();
  }

  @Get()
  @UseGuards(AdminSessionGuard)
  list(@Query() query: ListUsersQueryDto) {
    return this.users.list(query);
  }

  @Patch(':id')
  @UseGuards(AdminSessionGuard)
  update(
    @CurrentIdentity() identity: Identity,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AdminUpdateUserDto
  ) {
    return this.users.adminUpdate(identity.userId, id, body);
  }
}
