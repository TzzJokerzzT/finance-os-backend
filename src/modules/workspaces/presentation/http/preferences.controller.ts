import { Body, Controller, Get, Inject, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Authorize } from '../../../../shared/authz/presentation/authorize.decorator.js';
import { ResponseMessage } from '../../../../shared/presentation/http/envelope/response-message.decorator.js';
import { ValibotValidationPipe } from '../../../../shared/presentation/http/pipes/valibot-validation.pipe.js';
import type { SessionIdentity } from '../../../auth/application/dto/auth.dto.js';
import { CurrentIdentity } from '../../../auth/presentation/http/current-identity.decorator.js';
import { GetUserPreferencesUseCase } from '../../application/use-cases/get-user-preferences.use-case.js';
import { UpdateUserPreferencesUseCase } from '../../application/use-cases/update-user-preferences.use-case.js';
import type { UserPreferences } from '../../domain/entities/user-preferences.js';
import { ApiGetPreferencesDocs, ApiUpdatePreferencesDocs } from './preferences.swagger.js';
import { WORKSPACES_MESSAGES } from './workspaces.messages.js';
import {
  type UpdatePreferencesRequest,
  updatePreferencesSchema,
} from './workspaces.request-schemas.js';

@ApiTags('Preferences')
@Controller('preferences')
export class PreferencesController {
  constructor(
    @Inject(GetUserPreferencesUseCase) private readonly getPreferences: GetUserPreferencesUseCase,
    @Inject(UpdateUserPreferencesUseCase)
    private readonly updatePreferences: UpdateUserPreferencesUseCase,
  ) {}

  @Get()
  @Authorize({ permission: 'preferences:read', resource: 'user_preferences' })
  @ApiGetPreferencesDocs()
  @ResponseMessage(WORKSPACES_MESSAGES.preferencesRead)
  async get(@CurrentIdentity() identity: SessionIdentity): Promise<UserPreferences> {
    return this.getPreferences.execute({ userId: identity.user.id });
  }

  @Patch()
  @Authorize({ permission: 'preferences:update', resource: 'user_preferences' })
  @ApiUpdatePreferencesDocs()
  @ResponseMessage(WORKSPACES_MESSAGES.preferencesUpdated)
  async update(
    @CurrentIdentity() identity: SessionIdentity,
    @Body(new ValibotValidationPipe(updatePreferencesSchema)) body: UpdatePreferencesRequest,
  ): Promise<UserPreferences> {
    return this.updatePreferences.execute({
      userId: identity.user.id,
      ...body,
    });
  }
}
