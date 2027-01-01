import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Serves the single-file developer portal at /portal (signup, login, keys).
 * Explicit route so it takes precedence over the gateway's catch-all.
 */
@Controller('portal')
export class PortalPageController {
  private readonly html: string;

  constructor() {
    const candidates = [
      join(process.cwd(), 'public', 'portal.html'),
      join(__dirname, '..', '..', 'public', 'portal.html'),
    ];
    const found = candidates.find((p) => existsSync(p));
    this.html = found
      ? readFileSync(found, 'utf8')
      : '<h1>Portal asset not found</h1>';
  }

  @Get()
  index(@Res() res: Response): void {
    res.type('html').send(this.html);
  }
}
