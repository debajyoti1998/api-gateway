import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { MoreThan, Repository } from 'typeorm';
import { MailerService } from '../common/mailer.service';
import { Developer } from '../entities/developer.entity';
import {
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  SignupDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { DEFAULT_TIER } from './tiers';

export interface AuthResult {
  token: string;
  developer: {
    id: string;
    email: string;
    name: string | null;
    tier: string;
    emailVerified: boolean;
  };
}

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const RESET_TTL_MS = 60 * 60 * 1000; // 1h

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mailer: MailerService,
  ) {}

  private newToken(): { raw: string; hash: string } {
    const raw = randomBytes(32).toString('hex');
    return { raw, hash: createHash('sha256').update(raw).digest('hex') };
  }

  private hash(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  async signup(dto: SignupDto): Promise<AuthResult> {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.developers.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const verify = this.newToken();
    const developer = await this.developers.save(
      this.developers.create({
        email,
        passwordHash: await bcrypt.hash(dto.password, 10),
        name: dto.name ?? null,
        tier: DEFAULT_TIER,
        verifyTokenHash: verify.hash,
        verifyTokenExpiresAt: new Date(Date.now() + VERIFY_TTL_MS),
      }),
    );

    await this.sendVerifyEmail(developer.email, verify.raw);
    return this.toAuthResult(developer);
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const email = dto.email.toLowerCase().trim();
    const developer = await this.developers.findOne({ where: { email } });
    const ok =
      developer &&
      developer.active &&
      (await bcrypt.compare(dto.password, developer.passwordHash));
    if (!ok) throw new UnauthorizedException('Invalid email or password');

    return this.toAuthResult(developer);
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<{ verified: true }> {
    const developer = await this.developers.findOne({
      where: {
        verifyTokenHash: this.hash(dto.token),
        verifyTokenExpiresAt: MoreThan(new Date()),
      },
    });
    if (!developer) {
      throw new BadRequestException('Invalid or expired verification token');
    }
    developer.emailVerified = true;
    developer.verifyTokenHash = null;
    developer.verifyTokenExpiresAt = null;
    await this.developers.save(developer);
    return { verified: true };
  }

  /** Always resolves — never reveals whether the email exists. */
  async forgotPassword(dto: ForgotPasswordDto): Promise<{ ok: true }> {
    const email = dto.email.toLowerCase().trim();
    const developer = await this.developers.findOne({ where: { email } });
    if (developer && developer.active) {
      const reset = this.newToken();
      developer.resetTokenHash = reset.hash;
      developer.resetTokenExpiresAt = new Date(Date.now() + RESET_TTL_MS);
      await this.developers.save(developer);
      await this.sendResetEmail(developer.email, reset.raw);
    }
    return { ok: true };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ reset: true }> {
    const developer = await this.developers.findOne({
      where: {
        resetTokenHash: this.hash(dto.token),
        resetTokenExpiresAt: MoreThan(new Date()),
      },
    });
    if (!developer) {
      throw new BadRequestException('Invalid or expired reset token');
    }
    developer.passwordHash = await bcrypt.hash(dto.password, 10);
    developer.resetTokenHash = null;
    developer.resetTokenExpiresAt = null;
    await this.developers.save(developer);
    return { reset: true };
  }

  private async sendVerifyEmail(to: string, token: string): Promise<void> {
    const url = `${this.config.get('appBaseUrl')}/portal?verify=${token}`;
    await this.mailer.send({
      to,
      subject: 'Verify your email',
      text: `Welcome! Confirm your email to activate your account:\n\n${url}\n\nThis link expires in 24 hours.`,
    });
  }

  private async sendResetEmail(to: string, token: string): Promise<void> {
    const url = `${this.config.get('appBaseUrl')}/portal?reset=${token}`;
    await this.mailer.send({
      to,
      subject: 'Reset your password',
      text: `Reset your password using this link:\n\n${url}\n\nThis link expires in 1 hour. If you didn't request this, ignore this email.`,
    });
  }

  private async toAuthResult(developer: Developer): Promise<AuthResult> {
    const token = await this.jwt.signAsync({
      sub: developer.id,
      email: developer.email,
      tier: developer.tier,
    });
    return {
      token,
      developer: {
        id: developer.id,
        email: developer.email,
        name: developer.name,
        tier: developer.tier,
        emailVerified: developer.emailVerified,
      },
    };
  }
}
