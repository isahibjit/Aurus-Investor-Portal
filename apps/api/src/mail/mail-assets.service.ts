import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';

type MailAssetKind = 'logo' | 'banner' | 'attachment';

@Injectable()
export class MailAssetsService {
  private readonly logger = new Logger(MailAssetsService.name);
  private readonly bucket: string;
  private readonly s3: S3Client;
  private readonly allowedMimeTypes = new Set([
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/x-png',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'text/plain',
  ]);
  private readonly maxUploadBytes = 25 * 1024 * 1024;
  private readonly storagePrefix = 'mail-assets/';
  private readonly s3Region: string;
  private readonly s3Endpoint: string | undefined;
  private readonly s3PathStyle: boolean;

  constructor(private readonly configService: ConfigService) {
    const bucket = this.configService.get<string>('S3_BUCKET');
    if (!bucket) {
      throw new Error('S3_BUCKET is required for mail asset uploads.');
    }
    this.bucket = bucket;

    const rawEndpoint =
      this.configService.get<string>('S3_ENDPOINT')?.trim() || undefined;
    const s3Endpoint = this.normalizeS3Endpoint(rawEndpoint, bucket);
    const usePathStyle = s3Endpoint ? !this.isAwsEndpoint(s3Endpoint) : false;
    this.s3Endpoint = s3Endpoint;
    this.s3PathStyle = usePathStyle;
    this.s3Region = this.configService.get('S3_REGION') || 'us-east-1';

    this.s3 = new S3Client({
      endpoint: s3Endpoint,
      credentials: {
        accessKeyId: this.configService.get('S3_ACCESS_KEY')!,
        secretAccessKey: this.configService.get('S3_SECRET_KEY')!,
      },
      forcePathStyle: usePathStyle,
      region: this.s3Region,
    });
  }

  async uploadAsset(
    file: Express.Multer.File | undefined,
    kind: MailAssetKind,
  ) {
    if (!file) {
      throw new BadRequestException('File is required.');
    }

    const mimeType = (file.mimetype || '').toLowerCase();
    const originalName = (file.originalname || '').trim() || 'upload';
    if (
      kind !== 'attachment' &&
      !this.allowedMimeTypes.has(mimeType) &&
      !mimeType.startsWith('image/')
    ) {
      throw new BadRequestException(
        'Only image uploads are supported for email branding assets.',
      );
    }

    if (!file.size || file.size <= 0 || file.size > this.maxUploadBytes) {
      throw new BadRequestException('File size must be between 1 byte and 25MB.');
    }

    const safeFileName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const year = new Date().getFullYear();
    const month = String(new Date().getMonth() + 1).padStart(2, '0');
    const extension = this.getExtensionFromMime(mimeType, safeFileName);
    const storageKey = `${this.storagePrefix}${kind}/${year}/${month}/${randomUUID()}.${extension}`;

    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
          Body: file.buffer,
          ContentType: mimeType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to upload mail asset key=${storageKey} bucket=${this.bucket}. reason=${error?.message || error}`,
      );
      throw new InternalServerErrorException('Unable to upload email asset.');
    }

    const token = this.encodeStorageKey(storageKey);
    const proxyUrl = this.buildProxyAssetUrl(token);
    const s3Url = this.buildS3ObjectUrl(storageKey);
    return {
      kind,
      storageKey,
      token,
      url: s3Url || proxyUrl,
      s3Url: s3Url || null,
      proxyUrl,
      mimeType,
      sizeBytes: file.size,
    };
  }

  async readAssetByStorageKey(storageKey: string) {
    if (!storageKey.startsWith(this.storagePrefix)) {
      throw new BadRequestException('Invalid mail asset storage key.');
    }

    const response = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      }),
    );

    if (!response.Body) {
      throw new BadRequestException('Asset not found.');
    }

    const buffer = await this.toBuffer(response.Body as any);
    return {
      storageKey,
      buffer,
      contentType: response.ContentType || 'application/octet-stream',
      contentLength:
        typeof response.ContentLength === 'number'
          ? response.ContentLength
          : buffer.length,
    };
  }

  async readAsset(token: string) {
    const storageKey = this.decodeStorageKey(token);
    return this.readAssetByStorageKey(storageKey);
  }

  private buildProxyAssetUrl(token: string) {
    const explicitBase =
      this.configService.get<string>('MAIL_ASSET_PUBLIC_BASE_URL') ||
      this.configService.get<string>('API_PUBLIC_URL') ||
      'http://localhost:3000';
    const normalized = explicitBase.replace(/\/+$/, '');
    return `${normalized}/api/v1/mail/assets/${token}`;
  }

  private buildS3ObjectUrl(storageKey: string): string | null {
    const encodedKey = storageKey
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');

    const explicitBase = this.configService
      .get<string>('MAIL_ASSET_S3_PUBLIC_BASE_URL')
      ?.trim();
    if (explicitBase) {
      return `${explicitBase.replace(/\/+$/, '')}/${encodedKey}`;
    }

    if (this.s3Endpoint) {
      const trimmedEndpoint = this.s3Endpoint.replace(/\/+$/, '');
      if (this.isAwsEndpoint(trimmedEndpoint)) {
        try {
          const parsed = new URL(trimmedEndpoint);
          return `${parsed.protocol}//${this.bucket}.${parsed.host}/${encodedKey}`;
        } catch {
          return `${trimmedEndpoint}/${encodedKey}`;
        }
      }

      if (this.s3PathStyle) {
        return `${trimmedEndpoint}/${this.bucket}/${encodedKey}`;
      }

      try {
        const parsed = new URL(trimmedEndpoint);
        return `${parsed.protocol}//${this.bucket}.${parsed.host}/${encodedKey}`;
      } catch {
        return `${trimmedEndpoint}/${encodedKey}`;
      }
    }

    return `https://${this.bucket}.s3.${this.s3Region}.amazonaws.com/${encodedKey}`;
  }

  private encodeStorageKey(storageKey: string) {
    return Buffer.from(storageKey, 'utf8').toString('base64url');
  }

  private decodeStorageKey(token: string) {
    try {
      return Buffer.from(token, 'base64url').toString('utf8');
    } catch {
      throw new BadRequestException('Invalid asset token format.');
    }
  }

  private getExtensionFromMime(mimeType: string, fileName: string) {
    const byMime: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/pjpeg': 'jpg',
      'image/png': 'png',
      'image/x-png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'image/svg+xml': 'svg',
    };

    if (byMime[mimeType]) {
      return byMime[mimeType];
    }

    const nameMatch = fileName.match(/\.([a-zA-Z0-9]+)$/);
    if (nameMatch?.[1]) {
      return nameMatch[1].toLowerCase();
    }

    return 'png';
  }

  private async toBuffer(body: any): Promise<Buffer> {
    if (typeof body.transformToByteArray === 'function') {
      const bytes = await body.transformToByteArray();
      return Buffer.from(bytes);
    }

    if (body instanceof Readable) {
      const chunks: Buffer[] = [];
      for await (const chunk of body) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    }

    throw new BadRequestException('Unsupported storage stream response.');
  }

  private isAwsEndpoint(endpoint: string): boolean {
    return endpoint.toLowerCase().includes('amazonaws.com');
  }

  private normalizeS3Endpoint(
    endpoint: string | undefined,
    bucket: string,
  ): string | undefined {
    if (!endpoint) return undefined;

    const trimmed = endpoint.replace(/\/+$/, '');
    if (!this.isAwsEndpoint(trimmed)) {
      return trimmed;
    }

    try {
      const parsed = new URL(trimmed);
      const lowerBucket = bucket.toLowerCase();
      const lowerHost = parsed.hostname.toLowerCase();
      const bucketPrefix = `${lowerBucket}.`;

      if (lowerHost.startsWith(bucketPrefix)) {
        const normalizedHost = parsed.hostname.slice(bucketPrefix.length);
        return `${parsed.protocol}//${normalizedHost}${parsed.port ? `:${parsed.port}` : ''}`;
      }
      return trimmed;
    } catch {
      return trimmed;
    }
  }
}
