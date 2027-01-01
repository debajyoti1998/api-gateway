import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { BillingService } from './billing.service';
import { CurrentDeveloper } from './current-developer.decorator';
import { DeveloperAuthGuard } from './developer-auth.guard';
import {
  ChangeSubscriptionDto,
  CreateDeveloperKeyDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  SignupDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { PortalService } from './portal.service';
import { TierName, TIERS } from './tiers';
import { Developer } from '../entities/developer.entity';

/**
 * Public auth endpoints. Guarded by ThrottlerGuard to blunt brute-force and
 * signup-spam attacks (limits are per client IP, configurable via env).
 */
@UseGuards(ThrottlerGuard)
@Controller('developer')
export class DeveloperAuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  signup(@Body() dto: SignupDto) {
    return this.auth.signup(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('email/verify')
  @HttpCode(200)
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto);
  }

  @Post('password/forgot')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto);
  }

  @Post('password/reset')
  @HttpCode(200)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }
}

/** Authenticated self-service portal: the developer's own profile, keys, usage. */
@UseGuards(DeveloperAuthGuard)
@Controller('developer')
export class PortalController {
  constructor(
    private readonly portal: PortalService,
    private readonly config: ConfigService,
    private readonly billing: BillingService,
  ) {}

  @Get('me')
  me(@CurrentDeveloper() dev: Developer) {
    const tier = TIERS[dev.tier as keyof typeof TIERS] ?? TIERS.free;
    return {
      id: dev.id,
      email: dev.email,
      name: dev.name,
      tier: dev.tier,
      emailVerified: dev.emailVerified,
      rateLimitPerMinute: tier.rateLimitPerMinute,
      monthlyQuota: tier.monthlyQuota,
    };
  }

  @Get('plans')
  plans(@CurrentDeveloper() dev: Developer) {
    return this.portal.listPlans(dev.tier);
  }

  @Post('subscription')
  @HttpCode(200)
  changePlan(
    @CurrentDeveloper() dev: Developer,
    @Body() dto: ChangeSubscriptionDto,
  ) {
    // When billing is live, paid plans must be purchased via Stripe Checkout —
    // only downgrades to a free plan can be applied directly here.
    const target = TIERS[dto.tier as TierName];
    if (this.billing.isEnabled() && target.pricePerMonth > 0) {
      throw new BadRequestException(
        'Upgrade to a paid plan via billing checkout (POST /developer/billing/checkout)',
      );
    }
    return this.portal.changeTier(dev, dto.tier as TierName);
  }

  @Get('keys')
  listKeys(@CurrentDeveloper() dev: Developer) {
    return this.portal.listKeys(dev.id);
  }

  @Post('keys')
  createKey(
    @CurrentDeveloper() dev: Developer,
    @Body() dto: CreateDeveloperKeyDto,
  ) {
    if (
      this.config.get<boolean>('requireEmailVerification') &&
      !dev.emailVerified
    ) {
      throw new ForbiddenException(
        'Please verify your email before creating API keys',
      );
    }
    return this.portal.createKey(dev, dto);
  }

  @Delete('keys/:id')
  @HttpCode(204)
  revokeKey(
    @CurrentDeveloper() dev: Developer,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.portal.revokeKey(dev.id, id);
  }

  @Get('usage')
  usage(@CurrentDeveloper() dev: Developer) {
    return this.portal.usage(dev.id);
  }
}
