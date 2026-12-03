import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { resolveIdentity } from '../../shared/betterAuth';
import type { AuthenticatedRequest } from './contracts';

/**
 * Resolves the Better Auth session cookie through the shared auth instance and
 * attaches Nabdew's domain identity to the request. Resource authorization
 * still belongs to each service.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const auth = await resolveIdentity(req.headers);
    if (!auth) throw new UnauthorizedException('Authentication required');
    req.identity = auth.identity;
    return true;
  }
}
