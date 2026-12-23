export interface UserProfileView {
  id: string;
  email: string;
  displayName: string;
  hasAvatar: boolean;
  avatarUrl: string | null;
  avatarUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AvatarUploadIntentView {
  uploadId: string;
  uploadUrl: string;
  expiresAt: string;
  maxSizeBytes: number;
  requiredHeaders: Record<string, string>;
}

export interface PasswordChangedView {
  expiresAt: string;
  idleTimeoutSeconds: number;
}
