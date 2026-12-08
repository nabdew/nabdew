import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../../shared/database';
import { newId } from '../../../shared/ids';
import type { AdminUpdateUserDto, ListUsersQueryDto, UpdateProfileDto } from './users.dto';

/** Shape every user response returns: no password, session or auth internals. */
const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  isVerified: true,
  image: true,
  lastLogin: true,
  createdAt: true,
  updatedAt: true,
  profile: {
    select: {
      bio: true,
      jobTitle: true,
      company: true,
      timezone: true,
      locale: true
    }
  }
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  async findById(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: userSelect });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateProfile(userId: string, input: UpdateProfileDto) {
    const profile = {
      bio: input.bio,
      jobTitle: input.jobTitle,
      company: input.company,
      timezone: input.timezone,
      locale: input.locale
    };
    const hasProfileChanges = Object.values(profile).some((value) => value !== undefined);

    await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(hasProfileChanges
          ? {
              profile: {
                upsert: {
                  create: { id: newId(), ...stripUndefined(profile) },
                  update: stripUndefined(profile)
                }
              }
            }
          : {})
      }
    });

    // Keep Better Auth's copy of the name aligned so emails and recovery flows
    // address the person the way they asked to be addressed.
    if (input.name !== undefined) {
      await prisma.authUser.updateMany({ where: { id: userId }, data: { name: input.name } });
    }

    return this.findById(userId);
  }

  async list(query: ListUsersQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status === 'active' ? { isActive: true } : {}),
      ...(query.status === 'inactive' ? { isActive: false } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } }
            ]
          }
        : {})
    };

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize
      }),
      prisma.user.count({ where })
    ]);

    return {
      items,
      page,
      pageSize,
      total,
      pages: Math.max(1, Math.ceil(total / pageSize))
    };
  }

  async stats() {
    const [total, admins, active, verified, joinedThisWeek] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'admin' } }),
      prisma.user.count({ where: { isActive: true } }),
      prisma.user.count({ where: { isVerified: true } }),
      prisma.user.count({
        where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }
      })
    ]);
    return { total, admins, active, verified, joinedThisWeek };
  }

  /** Admins manage other accounts; they cannot lock themselves out. */
  async adminUpdate(actorId: string, userId: string, input: AdminUpdateUserDto) {
    if (actorId === userId && (input.isActive === false || input.role === 'user')) {
      throw new BadRequestException('You cannot deactivate or demote your own account');
    }

    const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!existing) throw new NotFoundException('User not found');

    await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.role === undefined ? {} : { role: input.role }),
        ...(input.isActive === undefined ? {} : { isActive: input.isActive })
      }
    });

    // Deactivation ends every session. Losing admin role ends privileged
    // sessions immediately so a merchant cookie cannot keep admin access.
    if (input.isActive === false || input.role === 'user') {
      await prisma.adminSession.deleteMany({ where: { userId } });
      await prisma.adminMfaChallenge.deleteMany({ where: { userId } });
    }
    if (input.isActive === false) {
      await prisma.authSession.deleteMany({ where: { userId } });
    }

    return this.findById(userId);
  }
}

function stripUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as Partial<T>;
}
