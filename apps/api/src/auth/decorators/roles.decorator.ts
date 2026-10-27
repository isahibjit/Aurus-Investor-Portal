import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@aurus/shared';

export const Roles = (...roles: UserRole[]) => SetMetadata('roles', roles);
