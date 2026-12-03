import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from './contracts';
import { ROLES_KEY } from './roles.decorator';
import type { Role } from './roles';

/**
 * Runs after SessionGuard: reads @Roles metadata and checks the resolved
 * identity's role. Missing identity is treated as forbidden, never as allowed.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const role = req.identity?.role;
    if (!role || !required.includes(role)) {
      throw new ForbiddenException('You do not have access to this resource');
    }
    return true;
  }
}
