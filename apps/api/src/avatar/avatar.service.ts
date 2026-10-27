import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import sharp = require('sharp');
import { readFile } from 'fs/promises';

@Injectable()
export class AvatarService {
  private readonly logger = new Logger(AvatarService.name);
  private readonly allowedMimeTypes = new Set([
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/x-png',
    'image/webp',
  ]);
  private readonly maxUploadBytes = 8 * 1024 * 1024;
  private readonly maxDimension = 512;
  private readonly signedUrlExpirySeconds = 24 * 60 * 60;
  private readonly bucket: string;
  private readonly s3: S3Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    this.bucket = this.configService.get('S3_BUCKET')!;
    const rawEndpoint =
      this.configService.get<string>('S3_ENDPOINT')?.trim() || undefined;
    const s3Endpoint = this.normalizeS3Endpoint(rawEndpoint, this.bucket);
    const usePathStyle = s3Endpoint ? !this.isAwsEndpoint(s3Endpoint) : false;

    this.s3 = new S3Client({
      endpoint: s3Endpoint,
      credentials: {
        accessKeyId: this.configService.get('S3_ACCESS_KEY')!,
        secretAccessKey: this.configService.get('S3_SECRET_KEY')!,
      },
      forcePathStyle: usePathStyle,
      region: this.configService.get('S3_REGION') || 'us-east-1',
    });
  }

  async uploadAvatarForUser(userId: string, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Profile image is required.');
    }

    const mimeType = (file.mimetype || '').toLowerCase();
    const originalName = (file.originalname || '').toLowerCase();
    const hasAllowedMime =
      this.allowedMimeTypes.has(mimeType) || mimeType.startsWith('image/');
    const hasAllowedExtension = /\.(jpg|jpeg|png|webp)$/.test(originalName);
    if (!hasAllowedMime && !hasAllowedExtension) {
      throw new BadRequestException(
        'Only JPG, PNG, or WEBP images are allowed.',
      );
    }

    if (file.size <= 0 || file.size > this.maxUploadBytes) {
      throw new BadRequestException(
        'Profile image must be between 1 byte and 8MB.',
      );
    }

    const inputBuffer = await this.getInputBuffer(file);
    if (!inputBuffer || inputBuffer.length <= 0) {
      throw new BadRequestException('Invalid image payload.');
    }

    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, avatarStorageKey: true },
    });
    if (!existing) {
      throw new BadRequestException('User not found.');
    }

    const detectedFormat = this.detectImageFormat(inputBuffer);

    let outputBuffer: Buffer;
    let outputMimeType = 'image/webp';
    let outputExtension = 'webp';
    try {
      outputBuffer = await sharp(inputBuffer, { failOn: 'none' })
        .rotate()
        .resize(this.maxDimension, this.maxDimension, {
          fit: 'cover',
          position: 'attention',
        })
        .webp({ quality: 84, effort: 4 })
        .toBuffer();
    } catch (error) {
      this.logger.warn(
        `Sharp processing failed for avatar upload; using original buffer fallback. userId=${userId} mimeType=${mimeType} originalName=${originalName} reason=${this.getErrorMessage(error)}`,
      );
      const fallbackFormat =
        detectedFormat ?? this.getFallbackFormat(originalName, mimeType);
      outputBuffer = inputBuffer;
      outputMimeType = fallbackFormat.mimeType;
      outputExtension = fallbackFormat.extension;
    }

    if (outputBuffer.length <= 0) {
      throw new BadRequestException('Invalid image output.');
    }

    const storageKey = `avatars/${userId}/${new Date().getFullYear()}/${randomUUID()}.${outputExtension}`;

    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
          Body: outputBuffer,
          ContentType: outputMimeType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    } catch (error) {
      this.logger.error(
        `Avatar upload to storage failed. userId=${userId} bucket=${this.bucket} key=${storageKey} region=${this.configService.get('S3_REGION') || 'us-east-1'} endpoint=${this.configService.get('S3_ENDPOINT') || 'aws-default'} reason=${this.getErrorMessage(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException('Unable to upload profile image.');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        avatarStorageKey: storageKey,
        avatarMimeType: outputMimeType,
        avatarUpdatedAt: new Date(),
      },
    });

    if (existing.avatarStorageKey && existing.avatarStorageKey !== storageKey) {
      try {
        await this.s3.send(
          new DeleteObjectCommand({
            Bucket: this.bucket,
            Key: existing.avatarStorageKey,
          }),
        );
      } catch (error) {
        this.logger.warn(
          `Failed to delete previous avatar. userId=${userId} bucket=${this.bucket} key=${existing.avatarStorageKey} reason=${this.getErrorMessage(error)}`,
        );
      }
    }

    const avatarUrl = await this.getSignedAvatarUrl(storageKey);
    return {
      avatarUrl,
      mimeType: outputMimeType,
      sizeBytes: outputBuffer.length,
      updatedAt: new Date().toISOString(),
    };
  }

  async getSignedAvatarUrl(storageKey?: string | null) {
    if (!storageKey) return null;
    return getSignedUrl(
      this.s3,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      }),
      { expiresIn: this.signedUrlExpirySeconds },
    );
  }

  private async getInputBuffer(file: Express.Multer.File): Promise<Buffer> {
    if (file.buffer && Buffer.isBuffer(file.buffer)) {
      return file.buffer;
    }

    if ((file as any).path) {
      try {
        return await readFile((file as any).path as string);
      } catch (error) {
        this.logger.warn(
          `Failed to read uploaded avatar from temp path. path=${(file as any).path} reason=${this.getErrorMessage(error)}`,
        );
        throw new BadRequestException('Unable to read uploaded image.');
      }
    }

    throw new BadRequestException('Uploaded image data is missing.');
  }

  private detectImageFormat(
    buffer: Buffer,
  ): { mimeType: string; extension: string } | null {
    if (buffer.length < 12) return null;

    const isJpeg =
      buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (isJpeg) {
      return { mimeType: 'image/jpeg', extension: 'jpg' };
    }

    const isPng =
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a;
    if (isPng) {
      return { mimeType: 'image/png', extension: 'png' };
    }

    const hasRiff =
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46;
    const hasWebp =
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50;
    if (hasRiff && hasWebp) {
      return { mimeType: 'image/webp', extension: 'webp' };
    }

    return null;
  }

  private getFallbackFormat(
    originalName: string,
    mimeType: string,
  ): { mimeType: string; extension: string } {
    if (mimeType === 'image/png' || originalName.endsWith('.png')) {
      return { mimeType: 'image/png', extension: 'png' };
    }
    if (mimeType === 'image/webp' || originalName.endsWith('.webp')) {
      return { mimeType: 'image/webp', extension: 'webp' };
    }
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  private getErrorMessage(error: unknown): string {
    if (!error) return 'unknown error';
    if (error instanceof Error) return error.message;
    if (typeof error === 'string') return error;
    try {
      return JSON.stringify(error);
    } catch {
      return 'unserializable error';
    }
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
        const normalized = `${parsed.protocol}//${normalizedHost}${parsed.port ? `:${parsed.port}` : ''}`;
        this.logger.warn(
          `S3_ENDPOINT included bucket host prefix; normalized endpoint from ${trimmed} to ${normalized}.`,
        );
        return normalized;
      }

      return trimmed;
    } catch {
      return trimmed;
    }
  }
}
