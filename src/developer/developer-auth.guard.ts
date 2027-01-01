import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Request } from 'express';
import { Repository } from 'typeorm';
import { Developer } from '../entities/developer.entity';

export interface DeveloperJwtPayload {
  sub: string;
  email: string;
  tier: string;
}

export type DeveloperRequest = Request & { developer?: Developer };

/**
 * Authenticates developer-portal requests via a Bearer JWT, then loads the
 * (still active) developer and attaches it to the request.
 */
@Injectable()
export class DeveloperAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(Developer)
    private readonly developers: Repository<Developer>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<DeveloperRequest>();
    const auth = req.header('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Missing bearer token');

    let payload: DeveloperJwtPayload;
    try {
      payload = await this.jwt.verifyAsync<DeveloperJwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const developer = await this.developers.findOne({
      where: { id: payload.sub },
    });
    if (!developer || !developer.active) {
      throw new UnauthorizedException('Account not found or disabled');
    }

    req.developer = developer;
    return true;
  }
}
