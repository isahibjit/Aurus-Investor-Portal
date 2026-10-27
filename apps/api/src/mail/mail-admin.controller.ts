import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { isMailTemplateKey } from './mail-template-definitions';
import { MailService } from './mail.service';
import { MailAssetsService } from './mail-assets.service';

type UpdateMailTemplateBody = {
  subject?: string;
  htmlBody?: string;
  fromName?: string | null;
  isEnabled?: boolean;
  attachments?: any[];
};

@Controller('mail/templates')
@UseGuards(RolesGuard)
@Roles('SUPER_ADMIN')
export class MailAdminController {
  constructor(
    private readonly mailService: MailService,
    private readonly prismaService: PrismaService,
    private readonly mailAssetsService: MailAssetsService,
  ) {}

  @Post('assets/upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadAsset(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { kind?: string },
    @Request() req: any,
  ) {
    const kind =
      body?.kind === 'attachment'
        ? 'attachment'
        : body?.kind === 'banner'
          ? 'banner'
          : 'logo';
    const uploaded = await this.mailAssetsService.uploadAsset(file, kind);

    await this.prismaService.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'MAIL_ASSET_UPLOADED',
        entityType: 'MAIL_ASSET',
        entityId: uploaded.token,
        metadata: {
          kind,
          fileName: file?.originalname,
          storageKey: uploaded.storageKey,
          sizeBytes: uploaded.sizeBytes,
          mimeType: uploaded.mimeType,
        },
      },
    });

    return uploaded;
  }

  @Get()
  async listTemplates() {
    return this.mailService.listTemplateConfigs();
  }

  @Get(':key')
  async getTemplate(@Param('key') key: string) {
    this.ensureTemplateKey(key);
    return this.mailService.getTemplateConfig(key);
  }

  @Patch(':key')
  async updateTemplate(
    @Param('key') key: string,
    @Body() body: UpdateMailTemplateBody,
    @Request() req: any,
  ) {
    this.ensureTemplateKey(key);

    const hasAnyInput =
      Object.prototype.hasOwnProperty.call(body || {}, 'subject') ||
      Object.prototype.hasOwnProperty.call(body || {}, 'htmlBody') ||
      Object.prototype.hasOwnProperty.call(body || {}, 'fromName') ||
      Object.prototype.hasOwnProperty.call(body || {}, 'isEnabled') ||
      Object.prototype.hasOwnProperty.call(body || {}, 'attachments');

    if (!hasAnyInput) {
      throw new BadRequestException(
        'At least one editable template field must be provided.',
      );
    }

    const updatePayload: UpdateMailTemplateBody = {};
    if (Object.prototype.hasOwnProperty.call(body || {}, 'subject')) {
      if (
        typeof body.subject !== 'string' ||
        body.subject.trim().length === 0
      ) {
        throw new BadRequestException('subject must be a non-empty string.');
      }
      updatePayload.subject = body.subject.trim();
    }

    if (Object.prototype.hasOwnProperty.call(body || {}, 'htmlBody')) {
      if (
        typeof body.htmlBody !== 'string' ||
        body.htmlBody.trim().length === 0
      ) {
        throw new BadRequestException('htmlBody must be a non-empty string.');
      }
      updatePayload.htmlBody = body.htmlBody.trim();
    }

    if (Object.prototype.hasOwnProperty.call(body || {}, 'fromName')) {
      if (body.fromName === null) {
        updatePayload.fromName = null;
      } else if (typeof body.fromName === 'string') {
        const trimmed = body.fromName.trim();
        updatePayload.fromName = trimmed.length > 0 ? trimmed : null;
      } else {
        throw new BadRequestException('fromName must be a string or null.');
      }
    }

    if (Object.prototype.hasOwnProperty.call(body || {}, 'isEnabled')) {
      if (typeof body.isEnabled !== 'boolean') {
        throw new BadRequestException('isEnabled must be a boolean.');
      }
      updatePayload.isEnabled = body.isEnabled;
    }

    if (Object.prototype.hasOwnProperty.call(body || {}, 'attachments')) {
      if (!Array.isArray(body.attachments)) {
        throw new BadRequestException('attachments must be an array.');
      }
      updatePayload.attachments = body.attachments;
    }

    const template = await this.mailService.updateTemplateConfig(key, {
      ...updatePayload,
      updatedByUserId: req.user.sub,
    });

    await this.prismaService.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'MAIL_TEMPLATE_UPDATED',
        entityType: 'MAIL_TEMPLATE',
        entityId: key,
        metadata: { changedFields: Object.keys(updatePayload) },
      },
    });

    return template;
  }

  @Post(':key/reset')
  async resetTemplate(@Param('key') key: string, @Request() req: any) {
    this.ensureTemplateKey(key);
    const template = await this.mailService.resetTemplateConfig(key);

    await this.prismaService.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'MAIL_TEMPLATE_RESET',
        entityType: 'MAIL_TEMPLATE',
        entityId: key,
      },
    });

    return template;
  }

  @Post(':key/test-send')
  async testSendTemplate(
    @Param('key') key: string,
    @Body() body: { toEmail?: string },
    @Request() req: any,
  ) {
    this.ensureTemplateKey(key);
    const toEmail =
      typeof body?.toEmail === 'string'
        ? body.toEmail.trim().toLowerCase()
        : '';

    if (!this.isValidEmail(toEmail)) {
      throw new BadRequestException('A valid toEmail is required.');
    }

    await this.mailService.sendTemplateTestEmail(key, toEmail);
    await this.prismaService.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'MAIL_TEMPLATE_TEST_SENT',
        entityType: 'MAIL_TEMPLATE',
        entityId: key,
        metadata: { toEmail },
      },
    });

    return {
      success: true,
      key,
      toEmail,
      message: 'Test email queued for delivery.',
    };
  }

  private ensureTemplateKey(key: string) {
    if (!isMailTemplateKey(key)) {
      throw new BadRequestException(`Unsupported mail template key: ${key}`);
    }
  }

  private isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }
}
