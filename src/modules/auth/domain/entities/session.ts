/** Por qué dejó de valer una sesión. `reuse` es la señal de un token robado. */
export type SessionRevocationReason = 'logout' | 'rotated' | 'reuse' | 'password_changed';

export interface SessionProps {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  lastUsedAt: Date;
  createdAt: Date;
  revokedAt: Date | null;
  revokedReason: SessionRevocationReason | null;
  rotatedAt: Date | null;
  rotatedToId: string | null;
  userAgent: string | null;
  ipAddress: string | null;
}

export class Session {
  private constructor(private readonly props: SessionProps) {}

  static start(input: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    now: Date;
    userAgent: string | null;
    ipAddress: string | null;
  }): Session {
    return new Session({
      id: input.id,
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      lastUsedAt: input.now,
      createdAt: input.now,
      revokedAt: null,
      revokedReason: null,
      rotatedAt: null,
      rotatedToId: null,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });
  }

  static fromPersistence(input: SessionProps): Session {
    return new Session(input);
  }

  get id(): string {
    return this.props.id;
  }

  get userId(): string {
    return this.props.userId;
  }

  get tokenHash(): string {
    return this.props.tokenHash;
  }

  get expiresAt(): Date {
    return this.props.expiresAt;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get revokedAt(): Date | null {
    return this.props.revokedAt;
  }

  get revokedReason(): SessionRevocationReason | null {
    return this.props.revokedReason;
  }

  get rotatedAt(): Date | null {
    return this.props.rotatedAt;
  }

  get rotatedToId(): string | null {
    return this.props.rotatedToId;
  }

  get lastUsedAt(): Date {
    return this.props.lastUsedAt;
  }

  get userAgent(): string | null {
    return this.props.userAgent;
  }

  get ipAddress(): string | null {
    return this.props.ipAddress;
  }

  isActive(now: Date): boolean {
    return this.props.revokedAt === null && this.props.expiresAt.getTime() > now.getTime();
  }

  /**
   * Indica si la sesión no fue revocada manualmente/por rotación pero venció por inactividad
   * (o por alcanzar el techo máximo de vida).
   */
  isExpired(now: Date): boolean {
    return this.props.revokedAt === null && this.props.expiresAt.getTime() <= now.getTime();
  }

  /**
   * Registra actividad y extiende la expiración deslizante a `now + idleTimeoutMs`, sin
   * superar el techo absoluto `createdAt + maxLifetimeMs` cuando se especifica.
   */
  extend(now: Date, idleTimeoutMs: number, maxLifetimeMs?: number): void {
    this.props.lastUsedAt = now;
    let nextMs = now.getTime() + idleTimeoutMs;

    if (maxLifetimeMs !== undefined) {
      const absoluteCapMs = this.props.createdAt.getTime() + maxLifetimeMs;
      nextMs = Math.min(nextMs, absoluteCapMs);
    }

    this.props.expiresAt = new Date(nextMs);
  }

  revoke(now: Date, reason: SessionRevocationReason): void {
    if (this.props.revokedAt !== null) {
      return;
    }

    this.props.revokedAt = now;
    this.props.revokedReason = reason;
  }

  /** La reemplaza una sesión nueva: el token viejo muere y queda el linaje. */
  markRotated(now: Date, replacedBySessionId: string): void {
    this.props.revokedAt = now;
    this.props.revokedReason = 'rotated';
    this.props.rotatedAt = now;
    this.props.rotatedToId = replacedBySessionId;
  }

  /**
   * Un token que llegó *después* de haber sido reemplazado solo puede venir de alguien
   * que conservó una copia. La ventana de gracia absorbe las carreras del propio
   * navegador (peticiones en paralelo justo cuando rota), que son legítimas.
   */
  isReuseAttempt(now: Date, graceMs: number): boolean {
    if (this.props.revokedReason !== 'rotated' || this.props.rotatedAt === null) {
      return false;
    }

    return now.getTime() - this.props.rotatedAt.getTime() > graceMs;
  }
}
