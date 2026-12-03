import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentIdentity } from '../../framework/current-identity.decorator';
import type { Identity } from '../../framework/contracts';
import { SessionGuard } from '../../framework/auth.guard';
import { Roles } from '../../framework/roles.decorator';
import { RolesGuard } from '../../framework/roles.guard';
import { AdminUpdateUserDto, ListUsersQueryDto, UpdateProfileDto } from './users.dto';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(SessionGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentIdentity() identity: Identity) {
    return this.users.findById(identity.userId);
  }

  @Patch('me')
  updateMe(@CurrentIdentity() identity: Identity, @Body() body: UpdateProfileDto) {
    return this.users.updateProfile(identity.userId, body);
  }

  @Get('stats')
  @UseGuards(RolesGuard)
  @Roles('admin')
  stats() {
    return this.users.stats();
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('admin')
  list(@Query() query: ListUsersQueryDto) {
    return this.users.list(query);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('admin')
  update(
    @CurrentIdentity() identity: Identity,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AdminUpdateUserDto
  ) {
    return this.users.adminUpdate(identity.userId, id, body);
  }
}
