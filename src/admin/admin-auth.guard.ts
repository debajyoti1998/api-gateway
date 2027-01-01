import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

/**
 * Guards all /admin endpoints. Requires a matching `x-admin-token` header
 * (or `Authorization: Bearer <token>`).
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const expected = this.config.get<string>('adminToken');

    const headerToken = req.header('x-admin-token');
    const auth = req.header('authorization');
    const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
    const provided = headerToken ?? bearer;

    if (!provided || !expected || provided !== expected) {
      throw new UnauthorizedException('Invalid or missing admin token');
    }
    return true;
  }
}
