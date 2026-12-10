import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import type { RequestWithUser } from './request-with-user';
import { SessionService } from './session.service';

const UNAUTHENTICATED = {
  error: 'UNAUTHENTICATED',
  message: 'Se requiere una sesión activa.',
};

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = request.cookies?.[this.config.sessionCookieName];

    if (typeof token !== 'string' || token.length === 0) {
      throw new UnauthorizedException(UNAUTHENTICATED);
    }

    const user = await this.sessions.resolve(token);

    if (!user) {
      throw new UnauthorizedException({
        error: 'UNAUTHENTICATED',
        message: 'La sesión no es válida o expiró.',
      });
    }

    request.user = user;

    return true;
  }
}
