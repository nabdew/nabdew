import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { AuthenticatedRequest, Identity } from './contracts';

/** Inject the identity that SessionGuard resolved for this request. */
export const CurrentIdentity = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Identity => {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.identity) throw new UnauthorizedException('Authentication required');
    return req.identity;
  }
);
