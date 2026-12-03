import type { Request } from 'express';
import type { Role } from './roles';

/** The domain identity the session cookie resolves to. */
export interface Identity {
  userId: string;
  email: string;
  name: string;
  role: Role;
  isAdmin: boolean;
  isActive: boolean;
  isVerified: boolean;
  createdAt: Date;
}

export interface AuthenticatedRequest extends Request {
  identity?: Identity;
}
