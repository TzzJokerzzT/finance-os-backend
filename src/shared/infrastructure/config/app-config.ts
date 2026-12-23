import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RateLimitProfile } from '../../application/rate-limit.js';
import { resolveDatabaseUrl } from '../database/connection-target.js';
import type { Env } from './env.js';

/** Acceso tipado a la configuración ya validada por `validateEnv`. */
@Injectable()
export class AppConfig {
  constructor(@Inject(ConfigService) private readonly config: ConfigService<Env, true>) {}

  get nodeEnv(): Env['NODE_ENV'] {
    return this.config.get('NODE_ENV', { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get port(): number {
    return this.config.get('PORT', { infer: true });
  }

  /** Conexión según el entorno: producción usa su base, el resto la de desarrollo y test. */
  get databaseUrl(): string {
    const url = resolveDatabaseUrl({
      NODE_ENV: this.nodeEnv,
      DATABASE_URL: this.config.get('DATABASE_URL', { infer: true }),
      TEST_DATABASE_URL: this.config.get('TEST_DATABASE_URL', { infer: true }),
      TEST_DIRECT_DATABASE_URL: this.config.get('TEST_DIRECT_DATABASE_URL', { infer: true }),
    });

    // `validateEnv` ya lo garantiza; esto impide construir la app con una conexión vacía.
    if (!url) {
      throw new Error(`No hay cadena de conexión configurada para NODE_ENV=${this.nodeEnv}.`);
    }

    return url;
  }

  get dbSsl(): 'require' | 'disable' {
    return this.config.get('DB_SSL', { infer: true });
  }

  get dbPoolMax(): number {
    return this.config.get('DB_POOL_MAX', { infer: true });
  }

  /** `null` cuando Upstash no está configurado (solo válido fuera de producción). */
  get redis(): { url: string; token: string } | null {
    const url = this.config.get('UPSTASH_REDIS_REST_URL', { infer: true });
    const token = this.config.get('UPSTASH_REDIS_REST_TOKEN', { infer: true });

    return url && token ? { url, token } : null;
  }

  get corsOrigin(): string {
    return this.config.get('CORS_ORIGIN', { infer: true });
  }

  get sessionCookieName(): string {
    return this.config.get('SESSION_COOKIE_NAME', { infer: true });
  }

  /** Vida máxima absoluta de una sesión (techo de seguridad). */
  get sessionTtlMs(): number {
    return this.config.get('SESSION_TTL_DAYS', { infer: true }) * 24 * 60 * 60 * 1000;
  }

  /** TTL deslizante de inactividad en segundos (alineado con el frontend: 1800 s = 30 min). */
  get sessionIdleTimeoutSeconds(): number {
    return this.config.get('SESSION_IDLE_TIMEOUT_SECONDS', { infer: true });
  }

  get sessionIdleTimeoutMs(): number {
    return this.sessionIdleTimeoutSeconds * 1000;
  }

  get sessionRotationGraceMs(): number {
    return this.config.get('SESSION_ROTATION_GRACE_SECONDS', { infer: true }) * 1000;
  }

  get bcryptCost(): number {
    return this.config.get('BCRYPT_COST', { infer: true });
  }

  /** En desarrollo y test la cookie no lleva `Secure` porque no hay HTTPS. */
  get cookieSecure(): boolean {
    return this.isProduction;
  }

  /** Swagger activo fuera de producción salvo que `SWAGGER_ENABLED` indique lo contrario. */
  get swaggerEnabled(): boolean {
    const explicit = this.config.get('SWAGGER_ENABLED', { infer: true });

    if (explicit === 'true') {
      return true;
    }

    if (explicit === 'false') {
      return false;
    }

    return !this.isProduction;
  }

  /** `null` cuando Cloudflare R2 no está configurado. */
  get r2(): {
    accountId: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    region: string;
    endpoint: string;
  } | null {
    const accountId = this.config.get('R2_ACCOUNT_ID', { infer: true });
    const accessKeyId = this.config.get('R2_ACCESS_KEY_ID', { infer: true });
    const secretAccessKey = this.config.get('R2_SECRET_ACCESS_KEY', { infer: true });
    const bucket = this.config.get('R2_BUCKET', { infer: true });
    const region = this.config.get('R2_REGION', { infer: true }) || 'auto';

    if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
      return null;
    }

    return {
      accountId,
      accessKeyId,
      secretAccessKey,
      bucket,
      region,
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    };
  }

  get reports(): {
    retentionDays: number;
    presignedUrlTtlSeconds: number;
    maxRows: number;
    maxRangeDays: number;
  } {
    return {
      retentionDays: this.config.get('REPORTS_RETENTION_DAYS', { infer: true }),
      presignedUrlTtlSeconds: this.config.get('REPORTS_PRESIGNED_URL_TTL_SECONDS', { infer: true }),
      maxRows: this.config.get('REPORTS_MAX_ROWS', { infer: true }),
      maxRangeDays: this.config.get('REPORTS_MAX_RANGE_DAYS', { infer: true }),
    };
  }

  get media(): {
    uploadPresignedUrlTtlSeconds: number;
    downloadPresignedUrlTtlSeconds: number;
    attachmentMaxSizeBytes: number;
    attachmentsMaxPerTransaction: number;
    avatarMaxSizeBytes: number;
  } {
    return {
      uploadPresignedUrlTtlSeconds: this.config.get('UPLOAD_PRESIGNED_URL_TTL_SECONDS', {
        infer: true,
      }),
      downloadPresignedUrlTtlSeconds: this.config.get('MEDIA_PRESIGNED_URL_TTL_SECONDS', {
        infer: true,
      }),
      attachmentMaxSizeBytes: this.config.get('ATTACHMENTS_MAX_SIZE_BYTES', { infer: true }),
      attachmentsMaxPerTransaction: this.config.get('ATTACHMENTS_MAX_PER_TRANSACTION', {
        infer: true,
      }),
      avatarMaxSizeBytes: this.config.get('AVATAR_MAX_SIZE_BYTES', { infer: true }),
    };
  }

  /** Cupo y ventana del perfil de rate limiting solicitado. */
  rateLimitFor(profile: RateLimitProfile): { limit: number; ttlMs: number } {
    const limits: Record<RateLimitProfile, number> = {
      global: this.config.get('THROTTLE_GLOBAL_LIMIT', { infer: true }),
      auth: this.config.get('THROTTLE_AUTH_LIMIT', { infer: true }),
      register: this.config.get('THROTTLE_REGISTER_LIMIT', { infer: true }),
    };

    return {
      limit: limits[profile],
      ttlMs: this.config.get('THROTTLE_TTL_SECONDS', { infer: true }) * 1000,
    };
  }
}
