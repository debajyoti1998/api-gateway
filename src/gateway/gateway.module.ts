import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { RequestLog } from '../entities/request-log.entity';
import { Route } from '../entities/route.entity';
import { ApiKeyGuard } from './api-key.guard';
import { ProxyController } from './proxy.controller';
import { ProxyService } from './proxy.service';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimitService } from './rate-limit.service';
import { RouteMatcherService } from './route-matcher.service';
import { UsageInterceptor } from './usage.interceptor';

@Module({
  imports: [TypeOrmModule.forFeature([Route, ApiKey, RequestLog, Developer])],
  controllers: [ProxyController],
  providers: [
    RouteMatcherService,
    RateLimitService,
    ProxyService,
    ApiKeyGuard,
    RateLimitGuard,
    UsageInterceptor,
  ],
})
export class GatewayModule {}
