import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { MessagingService } from './messaging.service';
import { FileInterceptor } from '@nestjs/platform-express';

@Controller('messaging')
@UseGuards(AuthGuard)
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Get('keys/me')
  async getMyEncryptionKey(@Request() req: any) {
    return this.messagingService.getEncryptionKeyForUser(req.user);
  }

  @Get('keys/me/private')
  async getMyEscrowPrivateKey(@Request() req: any) {
    return this.messagingService.getPrivateEncryptionKeyForUser(req.user);
  }

  @Post('keys/me')
  async upsertMyEncryptionKey(
    @Request() req: any,
    @Body()
    body: { publicKey?: string; algorithm?: string; privateKey?: string },
  ) {
    return this.messagingService.upsertEncryptionKeyForUser(
      req.user,
      body || {},
    );
  }

  @Get('threads')
  async getThreads(@Request() req: any) {
    return this.messagingService.getThreadsForUser(req.user);
  }

  @Post('threads')
  async createThread(
    @Request() req: any,
    @Body() body: { investorId?: string; subject?: string },
  ) {
    return this.messagingService.createThreadForUser(req.user, body || {});
  }

  @Get('threads/:threadId/messages')
  async getMessages(@Request() req: any, @Param('threadId') threadId: string) {
    return this.messagingService.getMessagesForThread(req.user, threadId);
  }

  @Get('threads/:threadId/key-bundle')
  async getThreadKeyBundle(
    @Request() req: any,
    @Param('threadId') threadId: string,
  ) {
    return this.messagingService.getThreadKeyBundleForUser(req.user, threadId);
  }

  @Post('threads/:threadId/seen')
  async markSeen(@Request() req: any, @Param('threadId') threadId: string) {
    return this.messagingService.markThreadMessagesSeenForUser(
      req.user,
      threadId,
    );
  }

  @Post('threads/:threadId/messages')
  async sendMessage(
    @Request() req: any,
    @Param('threadId') threadId: string,
    @Body()
    body: {
      contentKind?: 'TEXT' | 'ATTACHMENT';
      body?: string; // Replace ciphertext with plain text body
    },
  ) {
    return this.messagingService.postMessageForUser(
      req.user,
      threadId,
      body || {},
    );
  }

  @Post('threads/:threadId/attachments')
  @UseInterceptors(FileInterceptor('file'))
  async uploadAttachment(
    @Request() req: any,
    @Param('threadId') threadId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { fileName?: string; mimeType?: string },
  ) {
    return this.messagingService.uploadAttachmentForUser(
      req.user,
      threadId,
      file,
      body || {},
    );
  }
}
