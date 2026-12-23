import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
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
import type { SessionContext, SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import type { RequestWithIdentity } from '../../../auth/presentation/http/request-with-identity.js';
import { SessionGuard } from '../../../auth/presentation/http/session.guard.js';
import { setSessionCookie } from '../../../auth/presentation/http/session-cookie.js';
import type {
  AvatarUploadIntentView,
  PasswordChangedView,
  UserProfileView,
} from '../../application/dto/user-profile.dto.js';
import { ManageUserProfileUseCase } from '../../application/use-cases/manage-user-profile.use-case.js';
import { USERS_MESSAGES } from './users.messages.js';
import {
  type AvatarUploadIntentRequest,
  avatarUploadIntentSchema,
  type ChangePasswordRequest,
  type ConfirmAvatarUploadRequest,
  changePasswordSchema,
  confirmAvatarUploadSchema,
  type UpdateProfileRequest,
  updateProfileSchema,
} from './users.request-schemas.js';
import {
  ApiAvatarUploadIntentDocs,
  ApiChangePasswordDocs,
  ApiConfirmAvatarUploadDocs,
  ApiDeleteUserAvatarDocs,
  ApiGetUserProfileDocs,
  ApiUpdateUserProfileDocs,
} from './users.swagger.js';

function requestContext(request: RequestWithIdentity): SessionContext {
  const userAgent = request.headers['user-agent'];
  return {
    userAgent: typeof userAgent === 'string' ? userAgent : null,
    ipAddress: request.ip ?? null,
  };
}

@ApiTags('Users')
@Controller('users')
@UseGuards(SessionGuard)
export class UsersController {
  constructor(
    @Inject(ManageUserProfileUseCase) private readonly profiles: ManageUserProfileUseCase,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  @Get('me')
  @ApiGetUserProfileDocs()
  @ResponseMessage(USERS_MESSAGES.profile)
  async getMe(@CurrentIdentity() identity: SessionIdentity): Promise<UserProfileView> {
    return this.profiles.getProfile(identity.user.id);
  }

  @Patch('me')
  @ApiUpdateUserProfileDocs()
  @ResponseMessage(USERS_MESSAGES.profileUpdated)
  async updateMe(
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(updateProfileSchema)) body: UpdateProfileRequest,
  ): Promise<UserProfileView> {
    return this.profiles.updateProfile({
      userId: identity.user.id,
      displayName: body.displayName,
    });
  }

  @Patch('me/password')
  @ApiChangePasswordDocs()
  @RateLimitProfileDecorator('auth')
  @ResponseMessage(USERS_MESSAGES.passwordChanged)
  async changePassword(
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(changePasswordSchema)) body: ChangePasswordRequest,
    @Req() request: RequestWithIdentity,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PasswordChangedView> {
    const result = await this.profiles.changePassword({
      userId: identity.user.id,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      context: requestContext(request),
    });

    setSessionCookie(this.config, response, result.session);

    return result.view;
  }

  @Post('me/avatar/upload-intent')
  @HttpCode(HttpStatus.CREATED)
  @ApiAvatarUploadIntentDocs()
  @ResponseMessage(USERS_MESSAGES.avatarIntent)
  async createAvatarUploadIntent(
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(avatarUploadIntentSchema)) body: AvatarUploadIntentRequest,
  ): Promise<AvatarUploadIntentView> {
    return this.profiles.createAvatarUploadIntent({
      userId: identity.user.id,
      contentType: body.contentType,
      sizeBytes: body.sizeBytes,
    });
  }

  @Post('me/avatar/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiConfirmAvatarUploadDocs()
  @ResponseMessage(USERS_MESSAGES.avatarConfirmed)
  async confirmAvatarUpload(
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(confirmAvatarUploadSchema)) body: ConfirmAvatarUploadRequest,
    @Req() request: RequestWithIdentity,
  ): Promise<UserProfileView> {
    return this.profiles.confirmAvatarUpload({
      userId: identity.user.id,
      uploadId: body.uploadId,
      context: requestContext(request),
    });
  }

  @Delete('me/avatar')
  @HttpCode(HttpStatus.OK)
  @ApiDeleteUserAvatarDocs()
  @ResponseMessage(USERS_MESSAGES.avatarDeleted)
  async deleteAvatar(
    @CurrentIdentity() identity: SessionIdentity,
    @Req() request: RequestWithIdentity,
  ): Promise<UserProfileView> {
    return this.profiles.deleteAvatar({
      userId: identity.user.id,
      context: requestContext(request),
    });
  }
}
