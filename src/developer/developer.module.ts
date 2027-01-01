import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { RequestLog } from '../entities/request-log.entity';
import { Route } from '../entities/route.entity';
import { AuthService } from './auth.service';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import {
  DeveloperAuthController,
  PortalController,
} from './developer.controller';
import { DeveloperAuthGuard } from './developer-auth.guard';
import { DeveloperRoutesController } from './developer-routes.controller';
import { DeveloperRoutesService } from './developer-routes.service';
import { PortalPageController } from './portal-page.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Developer, ApiKey, RequestLog, Route]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwtSecret'),
        signOptions: { expiresIn: config.get<string>('jwtExpiresIn') },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.get<number>('authThrottleTtlMs')!,
          limit: config.get<number>('authThrottleLimit')!,
        },
      ],
    }),
  ],
  controllers: [
    DeveloperAuthController,
    PortalController,
    PortalPageController,
    DeveloperRoutesController,
    BillingController,
  ],
  providers: [
    AuthService,
    PortalService,
    DeveloperRoutesService,
    BillingService,
    DeveloperAuthGuard,
  ],
})
export class DeveloperModule {}
