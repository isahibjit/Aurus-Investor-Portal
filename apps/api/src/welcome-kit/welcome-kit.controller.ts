import {
  Controller,
  Get,
  Patch,
  Body,
  Param,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { WelcomeKitService } from './welcome-kit.service';
import { AuthGuard } from '../auth/guards/auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@aurus/shared';

@Controller('welcome-kit')
@UseGuards(AuthGuard, RolesGuard)
export class WelcomeKitController {
  constructor(private readonly welcomeKitService: WelcomeKitService) {}

  @Get('templates')
  @Roles('SUPER_ADMIN')
  async getAllTemplates() {
    return this.welcomeKitService.getAllTemplates();
  }

  @Get('templates/:role')
  async getTemplateByRole(@Param('role') role: UserRole) {
    // Only allow users to fetch their own role template, OR Admin can fetch any
    // For simplicity, any authenticated staff can fetch any role, but usually they'd fetch their own.
    return this.welcomeKitService.getTemplateByRole(role);
  }

  @Patch('templates/:role')
  @Roles('SUPER_ADMIN')
  async updateTemplate(
    @Param('role') role: UserRole,
    @Body()
    data: { title: string; focus: string; iconName: string; tasks: string[] },
  ) {
    return this.welcomeKitService.updateTemplate(role, data);
  }
}
