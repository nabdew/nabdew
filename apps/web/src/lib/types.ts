export type Role = 'user' | 'admin';

export interface Profile {
  bio: string | null;
  jobTitle: string | null;
  company: string | null;
  timezone: string;
  locale: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  isVerified: boolean;
  image: string | null;
  lastLogin: string | null;
  createdAt: string;
  updatedAt: string;
  profile: Profile | null;
}

export interface UserList {
  items: User[];
  page: number;
  pageSize: number;
  total: number;
  pages: number;
}

export interface UserStats {
  total: number;
  admins: number;
  active: number;
  verified: number;
  joinedThisWeek: number;
}
