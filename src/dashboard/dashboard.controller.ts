import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Serves the single-file admin dashboard at /dashboard.
 *
 * This is an explicit controller route (rather than static-file middleware) so
 * it reliably takes precedence over the gateway's catch-all proxy route.
 */
@Controller('dashboard')
export class DashboardController {
  private readonly html: string;

  constructor() {
    const candidates = [
      join(process.cwd(), 'public', 'index.html'),
      join(__dirname, '..', '..', 'public', 'index.html'),
    ];
    const found = candidates.find((p) => existsSync(p));
    this.html = found
      ? readFileSync(found, 'utf8')
      : '<h1>Dashboard asset not found</h1>';
  }

  @Get()
  index(@Res() res: Response): void {
    res.type('html').send(this.html);
  }
}
