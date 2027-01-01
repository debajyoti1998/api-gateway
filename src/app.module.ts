import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import configuration, { AppConfig } from './config/configuration';
import { CommonModule } from './common/common.module';
import { AdminModule } from './admin/admin.module';
import { DashboardController } from './dashboard/dashboard.controller';
import { DeveloperModule } from './developer/developer.module';
import { GatewayModule } from './gateway/gateway.module';
import { HealthController } from './health/health.controller';
import { ApiKey } from './entities/api-key.entity';
import { Developer } from './entities/developer.entity';
import { RequestLog } from './entities/request-log.entity';
import { Route } from './entities/route.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const db = config.get<AppConfig['db']>('db')!;
        return {
          type: 'postgres',
          // A single DATABASE_URL (Railway/Render/Heroku) wins; otherwise use the
          // discrete DB_* variables for local/Docker-compose runs.
          ...(db.url
            ? { url: db.url }
            : {
                host: db.host,
                port: db.port,
                username: db.username,
                password: db.password,
                database: db.name,
              }),
          ssl: db.ssl ? { rejectUnauthorized: false } : false,
          entities: [Route, ApiKey, RequestLog, Developer],
          synchronize: db.synchronize,
          retryAttempts: 10,
          retryDelay: 3000,
        };
      },
    }),

    CommonModule,
    AdminModule,
    DeveloperModule,
    // GatewayModule is imported last so its catch-all route is registered
    // after the specific /admin, /developer, /portal, /health and /dashboard routes.
    GatewayModule,
  ],
  controllers: [HealthController, DashboardController],
})
export class AppModule {}
