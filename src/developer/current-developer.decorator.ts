import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Developer } from '../entities/developer.entity';
import { DeveloperRequest } from './developer-auth.guard';

/** Injects the authenticated developer (set by DeveloperAuthGuard). */
export const CurrentDeveloper = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Developer => {
    const req = ctx.switchToHttp().getRequest<DeveloperRequest>();
    return req.developer!;
  },
);
