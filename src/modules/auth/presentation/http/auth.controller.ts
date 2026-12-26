import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AppConfig } from '../../../../shared/infrastructure/config/app-config.js';
import { RateLimitProfileDecorator } from '../../../../shared/presentation/http/decorators/rate-limit-profile.decorator.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { SessionContext, SessionIdentity } from '../../application/dto/auth.dto.js';
import { LoginUseCase } from '../../application/use-cases/login.use-case.js';
import { LogoutUseCase } from '../../application/use-cases/logout.use-case.js';
import { RegisterUserUseCase } from '../../application/use-cases/register-user.use-case.js';
import { AUTH_MESSAGES } from './auth.messages.js';
import {
  type LoginRequest,
  loginSchema,
  type RegisterRequest,
  registerSchema,
} from './auth.request-schemas.js';
import { ApiLoginDocs, ApiLogoutDocs, ApiMeDocs, ApiRegisterDocs } from './auth.swagger.js';
import { CurrentIdentity } from './current-identity.decorator.js';
import type { RequestWithIdentity } from './request-with-identity.js';
import { SessionGuard } from './session.guard.js';
import { clearSessionCookie, setSessionCookie } from './session-cookie.js';

function currentSessionToken(request: RequestWithIdentity, cookieName: string): string | null {
  return request.cookies?.[cookieName] ?? null;
}

function sessionContextOf(request: RequestWithIdentity): SessionContext {
  return {
    userAgent: request.headers['user-agent'] ?? null,
    ipAddress: request.ip ?? null,
  };
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(RegisterUserUseCase) private readonly registerUser: RegisterUserUseCase,
    @Inject(LoginUseCase) private readonly loginUser: LoginUseCase,
    @Inject(LogoutUseCase) private readonly logoutUser: LogoutUseCase,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  @Post('register')
  @ApiRegisterDocs()
  @RateLimitProfileDecorator('register')
  @ResponseMessage(AUTH_MESSAGES.registered)
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body(new ValibotValidationPipe(registerSchema)) body: RegisterRequest,
    @Req() request: RequestWithIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionIdentity> {
    const result = await this.registerUser.execute({
      ...body,
      ...sessionContextOf(request),
      currentSessionToken: currentSessionToken(request, this.config.sessionCookieName),
    });

    setSessionCookie(this.config, response, result.session);

    return {
      user: result.user,
      workspace: result.workspace,
      expiresAt: result.session.expiresAt.toISOString(),
      idleTimeoutSeconds: this.config.sessionIdleTimeoutSeconds,
    };
  }

  @Post('login')
  @ApiLoginDocs()
  @RateLimitProfileDecorator('auth')
  @ResponseMessage(AUTH_MESSAGES.loggedIn)
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ValibotValidationPipe(loginSchema)) body: LoginRequest,
    @Req() request: RequestWithIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionIdentity> {
    const result = await this.loginUser.execute({
      ...body,
      ...sessionContextOf(request),
      currentSessionToken: currentSessionToken(request, this.config.sessionCookieName),
    });

    setSessionCookie(this.config, response, result.session);

    return {
      user: result.user,
      workspace: result.workspace,
      expiresAt: result.session.expiresAt.toISOString(),
      idleTimeoutSeconds: this.config.sessionIdleTimeoutSeconds,
    };
  }

  /**
   * Idempotente: revoca la sesión si existe y está activa, limpia la cookie siempre y
   * responde 204 incluso si no había cookie o la sesión ya expiró por inactividad.
   */
  @Post('logout')
  @ApiLogoutDocs()
  @RateLimitProfileDecorator('auth')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: RequestWithIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = request.cookies?.[this.config.sessionCookieName];

    if (typeof token === 'string' && token.length > 0) {
      await this.logoutUser.execute({ token });
    }

    clearSessionCookie(this.config, response);
  }

  // Usa el perfil `global` (lectura de sesión, 100/min por defecto) en lugar del límite
  // estricto de `auth` pensado para frenar fuerza bruta en login (KAN-298 / KAN-325).
  @Get('me')
  @ApiMeDocs()
  @UseGuards(SessionGuard)
  @ResponseMessage(AUTH_MESSAGES.sessionActive)
  me(@CurrentIdentity() identity: SessionIdentity): SessionIdentity {
    return identity;
  }
}
