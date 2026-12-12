import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards
} from '@nestjs/common';
import type { AdminPrincipal } from '../admin-auth/core/engine';
import {
  AdminOriginGuard,
  AdminPermissionsGuard,
  AdminSessionGuard,
  CurrentAdmin,
  RequireAdminPermissions
} from '../admin-auth/admin-auth.guards';
import { AdminUpdateUserDto, ListUsersQueryDto } from './users.dto';
import { UsersService } from './users.service';

/** Platform administration of merchant accounts. Admin session + permission required. */
@Controller('admin/users')
@UseGuards(AdminSessionGuard, AdminPermissionsGuard)
export class AdminUsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}

  @Get('stats')
  @RequireAdminPermissions('users:read')
  @Header('Cache-Control', 'no-store')
  stats() {
    return this.users.stats();
  }

  @Get()
  @RequireAdminPermissions('users:read')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListUsersQueryDto) {
    return this.users.list(query);
  }

  @Patch(':id')
  @UseGuards(AdminOriginGuard)
  @RequireAdminPermissions('users:write')
  update(
    @CurrentAdmin() admin: AdminPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AdminUpdateUserDto
  ) {
    return this.users.adminUpdate(admin.adminId, id, body);
  }
}
