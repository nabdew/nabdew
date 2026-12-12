import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Request bodies for the admin auth endpoints. The global ValidationPipe runs
 * with `whitelist` + `forbidNonWhitelisted`, so any extra field — a `role`,
 * `isAdmin`, `adminId`, `mfaVerified` — is rejected with 400 rather than ignored.
 */
export class AdminLoginDto {
  @IsString()
  @MaxLength(254)
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Enter your password.' })
  @MaxLength(128)
  password!: string;
}

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const TOTP_CODE = /^\d{6}$/;

export class AdminChallengeDto {
  @IsString()
  @Matches(CHALLENGE, { message: 'Invalid sign-in reference.' })
  challengeToken!: string;
}

export class AdminMfaCodeDto extends AdminChallengeDto {
  @IsString()
  @Matches(TOTP_CODE, { message: 'Enter the 6-digit code from your authenticator app.' })
  code!: string;
}
