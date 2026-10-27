import {
  Body,
  Controller,
  Get,
  Patch,
  Request,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PlatformSettingsService } from './platform-settings.service';

@Controller('platform-settings')
@UseGuards(RolesGuard)
export class PlatformSettingsController {
  constructor(private platformSettingsService: PlatformSettingsService) {}

  @Get('solicitor-fee-default')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MARKETING', 'BROKER')
  async getSolicitorFeeDefault() {
    return this.platformSettingsService.getSolicitorFeeDefault();
  }

  @Patch('solicitor-fee-default')
  @Roles('SUPER_ADMIN')
  async updateSolicitorFeeDefault(@Body() body: any, @Request() req: any) {
    return this.platformSettingsService.updateSolicitorFeeDefault(
      body,
      req.user.sub,
    );
  }

  @Get('broker-document-types')
  @Roles('SUPER_ADMIN', 'ADMIN', 'BROKER')
  async getBrokerDocumentTypes() {
    return this.platformSettingsService.getBrokerDocumentTypes();
  }

  @Patch('broker-document-types')
  @Roles('SUPER_ADMIN')
  async updateBrokerDocumentTypes(@Body() body: any, @Request() req: any) {
    return this.platformSettingsService.updateBrokerDocumentTypes(
      body,
      req.user.sub,
    );
  }
}
