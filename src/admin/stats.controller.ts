import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from './admin-auth.guard';
import { StatsService } from './stats.service';

@UseGuards(AdminAuthGuard)
@Controller('admin/stats')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get()
  overview() {
    return this.stats.overview();
  }

  @Get('logs')
  logs(@Query('limit') limit?: string) {
    return this.stats.recentLogs(limit ? parseInt(limit, 10) : 50);
  }
}
