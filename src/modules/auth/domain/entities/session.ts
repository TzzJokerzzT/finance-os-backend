/** Se refresca `lastUsedAt` como máximo una vez por hora para no escribir en cada petición. */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export interface SessionProps {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  lastUsedAt: Date;
  revokedAt: Date | null;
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
      revokedAt: null,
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

  get revokedAt(): Date | null {
    return this.props.revokedAt;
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

  needsTouch(now: Date): boolean {
    return now.getTime() - this.props.lastUsedAt.getTime() > TOUCH_INTERVAL_MS;
  }

  revoke(now: Date): void {
    this.props.revokedAt = now;
  }
}
