import type { AuditLogRepository } from '../../../../shared/application/ports/audit-log.port.js';
import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  type AllowedImageMimeType,
  type FileSecurityValidatorPort,
  UnsupportedFileTypeError,
} from '../../../../shared/application/ports/file-security-validator.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import {
  ObjectStorageNotConfiguredError,
  type ObjectStoragePort,
  ObjectStorageSizeExceededError,
} from '../../../../shared/application/ports/object-storage.port.js';
import type { IssuedSession, SessionContext } from '../../../auth/application/dto/auth.dto.js';
import type { SessionIssuer } from '../../../auth/application/services/session-issuer.js';
import type { User } from '../../../auth/domain/entities/user.js';
import { InvalidSessionError } from '../../../auth/domain/errors/auth.errors.js';
import type { PasswordHasher } from '../../../auth/domain/ports/password-hasher.port.js';
import type { SessionRepository } from '../../../auth/domain/ports/session.repository.js';
import type { UserRepository } from '../../../auth/domain/ports/user.repository.js';
import { DisplayName } from '../../../auth/domain/value-objects/display-name.js';
import { PasswordPolicy } from '../../../auth/domain/value-objects/password-policy.js';
import {
  AvatarUploadNotFoundError,
  InvalidCurrentPasswordError,
  SamePasswordNotAllowedError,
} from '../../domain/errors/user-profile.errors.js';
import type {
  AvatarUploadIntentView,
  PasswordChangedView,
  UserProfileView,
} from '../dto/user-profile.dto.js';

export interface UserMediaConfig {
  uploadPresignedUrlTtlSeconds: number;
  downloadPresignedUrlTtlSeconds: number;
  avatarMaxSizeBytes: number;
  idleTimeoutSeconds: number;
}

function buildAvatarStagingKey(userId: string, uploadId: string): string {
  return `staging/avatars/${userId}/${uploadId}`;
}

function buildAvatarFinalKey(userId: string, uploadId: string): string {
  return `users/${userId}/avatar/${uploadId}.webp`;
}

export class ManageUserProfileUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessionIssuer: SessionIssuer,
    private readonly storage: ObjectStoragePort,
    private readonly validator: FileSecurityValidatorPort,
    private readonly auditLogs: AuditLogRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly config: UserMediaConfig,
  ) {}

  async getProfile(userId: string): Promise<UserProfileView> {
    const user = await this.requireUser(userId);
    return this.toProfileView(user);
  }

  async updateProfile(input: { userId: string; displayName: string }): Promise<UserProfileView> {
    const displayName = DisplayName.create(input.displayName);
    const now = this.clock.now();
    const updated = await this.users.updateDisplayName?.(input.userId, displayName.value, now);
    if (!updated) {
      throw new InvalidSessionError();
    }

    return this.toProfileView(updated);
  }

  async changePassword(input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    context: SessionContext;
  }): Promise<{ session: IssuedSession; view: PasswordChangedView }> {
    const user = await this.requireUser(input.userId);
    const currentMatches = await this.hasher.verify(input.currentPassword, user.passwordHash);
    if (!currentMatches) {
      throw new InvalidCurrentPasswordError();
    }

    PasswordPolicy.assert(input.newPassword);

    if (input.newPassword === input.currentPassword) {
      throw new SamePasswordNotAllowedError();
    }

    const now = this.clock.now();
    const nextHash = await this.hasher.hash(input.newPassword);
    await this.users.updatePasswordHash?.(user.id, nextHash, now);

    // Revoca todas las sesiones previas (otros dispositivos) y emite una sesión nueva para el actual.
    await this.sessions.revokeAllForUser(user.id, now, 'password_changed');
    const session = await this.sessionIssuer.issue(user.id, input.context);

    await this.auditLogs.recordEvent({
      actorUserId: user.id,
      workspaceId: null,
      action: 'user:password_changed',
      resource: `user:${user.id}`,
      reason: 'Cambio de contraseña y revocación de sesiones anteriores',
      ipAddress: input.context.ipAddress,
      userAgent: input.context.userAgent,
    });

    return {
      session,
      view: {
        expiresAt: session.expiresAt.toISOString(),
        idleTimeoutSeconds: this.config.idleTimeoutSeconds,
      },
    };
  }

  async createAvatarUploadIntent(input: {
    userId: string;
    contentType: string;
    sizeBytes: number;
  }): Promise<AvatarUploadIntentView> {
    if (!this.storage.isConfigured()) {
      throw new ObjectStorageNotConfiguredError();
    }

    const normalizedMime = input.contentType.trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(normalizedMime as AllowedImageMimeType)) {
      throw new UnsupportedFileTypeError(
        'La foto de perfil solo admite imágenes JPEG, PNG o WebP.',
      );
    }

    if (input.sizeBytes <= 0 || input.sizeBytes > this.config.avatarMaxSizeBytes) {
      throw new ObjectStorageSizeExceededError(this.config.avatarMaxSizeBytes);
    }

    const uploadId = this.ids.generate();
    const stagingKey = buildAvatarStagingKey(input.userId, uploadId);
    const signed = await this.storage.getPresignedUploadUrl({
      key: stagingKey,
      contentType: normalizedMime,
      contentLength: input.sizeBytes,
      expiresInSeconds: this.config.uploadPresignedUrlTtlSeconds,
    });

    return {
      uploadId,
      uploadUrl: signed.url,
      expiresAt: signed.expiresAt.toISOString(),
      maxSizeBytes: this.config.avatarMaxSizeBytes,
      requiredHeaders: signed.requiredHeaders,
    };
  }

  async confirmAvatarUpload(input: {
    userId: string;
    uploadId: string;
    context: SessionContext;
  }): Promise<UserProfileView> {
    if (!this.storage.isConfigured()) {
      throw new ObjectStorageNotConfiguredError();
    }

    const user = await this.requireUser(input.userId);
    const stagingKey = buildAvatarStagingKey(user.id, input.uploadId);

    const staged = await this.storage.getObjectBuffer({
      key: stagingKey,
      maxBytes: this.config.avatarMaxSizeBytes,
    });

    if (!staged) {
      throw new AvatarUploadNotFoundError();
    }

    let validated: Awaited<ReturnType<FileSecurityValidatorPort['validateAndSanitize']>>;
    try {
      validated = await this.validator.validateAndSanitize({
        buffer: staged.body,
        profile: 'AVATAR',
        maxBytes: this.config.avatarMaxSizeBytes,
        declaredContentType: staged.contentType ?? undefined,
      });
    } catch (error) {
      // Limpia inmediatamente cualquier archivo inválido o malicioso de la cuarentena.
      await this.storage.deleteObject(stagingKey);
      throw error;
    }

    const finalKey = buildAvatarFinalKey(user.id, input.uploadId);
    await this.storage.putObject({
      key: finalKey,
      body: validated.sanitizedBuffer,
      contentType: validated.contentType,
      contentDisposition: 'inline; filename="avatar.webp"',
      metadata: {
        user_id: user.id,
        sha256: validated.sha256,
      },
    });

    // Borra cuarentena tras promover la imagen limpia.
    await this.storage.deleteObject(stagingKey);

    const previousAvatarKey = user.avatarKey;
    const now = this.clock.now();
    const updated = await this.users.updateAvatar?.(user.id, finalKey, now);
    if (!updated) {
      throw new InvalidSessionError();
    }

    if (previousAvatarKey && previousAvatarKey !== finalKey) {
      await this.storage.deleteObject(previousAvatarKey);
    }

    await this.auditLogs.recordEvent({
      actorUserId: user.id,
      workspaceId: null,
      action: 'user:avatar_updated',
      resource: `user:${user.id}`,
      reason: `Foto de perfil actualizada (${validated.sizeBytes} bytes, sha256=${validated.sha256.slice(0, 12)})`,
      ipAddress: input.context.ipAddress,
      userAgent: input.context.userAgent,
    });

    return this.toProfileView(updated);
  }

  async deleteAvatar(input: { userId: string; context: SessionContext }): Promise<UserProfileView> {
    const user = await this.requireUser(input.userId);
    const previousAvatarKey = user.avatarKey;

    if (previousAvatarKey && this.storage.isConfigured()) {
      await this.storage.deleteObject(previousAvatarKey);
    }

    const now = this.clock.now();
    const updated = await this.users.updateAvatar?.(user.id, null, now);
    if (!updated) {
      throw new InvalidSessionError();
    }

    if (previousAvatarKey) {
      await this.auditLogs.recordEvent({
        actorUserId: user.id,
        workspaceId: null,
        action: 'user:avatar_deleted',
        resource: `user:${user.id}`,
        reason: 'Foto de perfil eliminada',
        ipAddress: input.context.ipAddress,
        userAgent: input.context.userAgent,
      });
    }

    return this.toProfileView(updated);
  }

  private async requireUser(userId: string): Promise<User> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new InvalidSessionError();
    }
    return user;
  }

  private async toProfileView(user: User): Promise<UserProfileView> {
    let avatarUrl: string | null = null;
    if (user.avatarKey && this.storage.isConfigured()) {
      const signed = await this.storage.getPresignedDownloadUrl({
        key: user.avatarKey,
        filename: 'avatar.webp',
        contentType: 'image/webp',
        disposition: 'inline',
        expiresInSeconds: this.config.downloadPresignedUrlTtlSeconds,
      });
      avatarUrl = signed.url;
    }

    return {
      id: user.id,
      email: user.email.value,
      displayName: user.displayName,
      hasAvatar: user.avatarKey !== null,
      avatarUrl,
      avatarUpdatedAt: user.avatarUpdatedAt ? user.avatarUpdatedAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }
}
