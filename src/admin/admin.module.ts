import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from '../entities/api-key.entity';
import { Developer } from '../entities/developer.entity';
import { RequestLog } from '../entities/request-log.entity';
import { Route } from '../entities/route.entity';
import { AdminAuthGuard } from './admin-auth.guard';
import { ApiKeysController } from './api-keys.controller';
import { ApiKeysService } from './api-keys.service';
import { DevelopersAdminController } from './developers.controller';
import { DevelopersAdminService } from './developers.service';
import { RoutesController } from './routes.controller';
import { RoutesService } from './routes.service';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Route, ApiKey, RequestLog, Developer]),
  ],
  controllers: [
    RoutesController,
    ApiKeysController,
    StatsController,
    DevelopersAdminController,
  ],
  providers: [
    RoutesService,
    ApiKeysService,
    StatsService,
    DevelopersAdminService,
    AdminAuthGuard,
  ],
})
export class AdminModule {}
