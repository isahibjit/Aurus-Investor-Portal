import { Body, Controller, Get, Headers, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { SignatureService } from './signature.service';

@Controller('signature')
export class SignatureController {
  constructor(private signatureService: SignatureService) {}

  @Get('callback')
  handleCallback(@Query('code') code: string, @Res() res: Response) {
    return res.send(
      code
        ? 'Signature provider consent successful. You can close this tab.'
        : 'Signature callback received.',
    );
  }

  @Post('webhook')
  async webhook(
    @Body() payload: any,
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-zoho-signature') signatureHeader?: string,
    @Headers('x-zoho-sign-webhook-secret') sharedSecretHeader?: string,
  ) {
    await this.signatureService.handleWebhook(
      payload,
      req.rawBody,
      signatureHeader,
      sharedSecretHeader,
    );
    return { received: true };
  }
}

@Controller('docusign')
export class SignatureAliasController {
  constructor(private signatureService: SignatureService) {}

  @Get('callback')
  handleCallback(@Query('code') code: string, @Res() res: Response) {
    return res.send(
      code
        ? 'Signature provider consent successful. You can close this tab.'
        : 'Signature callback received.',
    );
  }

  @Post('webhook')
  async webhook(
    @Body() payload: any,
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-zoho-signature') signatureHeader?: string,
    @Headers('x-zoho-sign-webhook-secret') sharedSecretHeader?: string,
  ) {
    await this.signatureService.handleWebhook(
      payload,
      req.rawBody,
      signatureHeader,
      sharedSecretHeader,
    );
    return { received: true };
  }
}
