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
import type { Response } from 'express';
import { RateLimitProfile } from '../../common/http/rate-limit-profile.decorator';
import { ValibotValidationPipe } from '../../common/pipes/valibot-validation.pipe';
import { AppConfig } from '../../config/app-config';
import { type LoginInput, loginSchema, type RegisterInput, registerSchema } from './auth.schemas';
import { AuthService } from './auth.service';
import {
  type AuthenticatedUser,
  type PublicUser,
  type SessionMeta,
  toPublicUser,
  type WorkspaceSummary,
} from './auth.types';
import { CurrentUser } from './current-user.decorator';
import type { RequestWithUser } from './request-with-user';
import { SessionGuard } from './session.guard';
import { clearSessionCookie, setSessionCookie } from './session-cookie';

export interface AuthResponse {
  user: PublicUser;
  workspace: WorkspaceSummary | null;
}

function sessionMetaOf(request: RequestWithUser): SessionMeta {
  return {
    userAgent: request.headers['user-agent'] ?? null,
    ipAddress: request.ip ?? null,
  };
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  @Post('register')
  @RateLimitProfile('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body(new ValibotValidationPipe(registerSchema)) body: RegisterInput,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const outcome = await this.auth.register(body, sessionMetaOf(request));
    setSessionCookie(this.config, response, outcome.session);

    return { user: outcome.user, workspace: outcome.workspace };
  }

  @Post('login')
  @RateLimitProfile('auth')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ValibotValidationPipe(loginSchema)) body: LoginInput,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const outcome = await this.auth.login(body, sessionMetaOf(request));
    setSessionCookie(this.config, response, outcome.session);

    return { user: outcome.user, workspace: outcome.workspace };
  }

  @Post('logout')
  @RateLimitProfile('auth')
  @UseGuards(SessionGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = request.cookies?.[this.config.sessionCookieName];

    if (token) {
      await this.auth.logout(token);
    }

    clearSessionCookie(this.config, response);
  }

  @Get('me')
  @RateLimitProfile('auth')
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: AuthenticatedUser): AuthResponse {
    return { user: toPublicUser(user), workspace: user.workspace };
  }
}
