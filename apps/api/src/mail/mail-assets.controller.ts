import { Controller, Get, Param, Res, StreamableFile } from '@nestjs/common';
import { Response } from 'express';
import { MailAssetsService } from './mail-assets.service';

@Controller('mail/assets')
export class MailAssetsController {
  constructor(private readonly mailAssetsService: MailAssetsService) {}

  @Get(':token')
  async getAsset(
    @Param('token') token: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const asset = await this.mailAssetsService.readAsset(token);
    response.setHeader('Content-Type', asset.contentType);
    response.setHeader('Content-Length', String(asset.contentLength));
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(asset.buffer);
  }
}
