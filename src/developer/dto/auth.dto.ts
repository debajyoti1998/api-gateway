import { IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { TIERS } from '../tiers';

export class SignupDto {
  @IsEmail()
  email: string;

  @MinLength(8, { message: 'password must be at least 8 characters' })
  password: string;

  @IsOptional()
  @IsString()
  name?: string;
}

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}

export class CreateDeveloperKeyDto {
  @IsString()
  name: string;
}

export class ForgotPasswordDto {
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  token: string;

  @MinLength(8, { message: 'password must be at least 8 characters' })
  password: string;
}

export class VerifyEmailDto {
  @IsString()
  token: string;
}

export class ChangeSubscriptionDto {
  @IsIn(Object.keys(TIERS), {
    message: `tier must be one of: ${Object.keys(TIERS).join(', ')}`,
  })
  tier: string;
}
