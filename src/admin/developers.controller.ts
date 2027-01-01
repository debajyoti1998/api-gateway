import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthGuard } from './admin-auth.guard';
import { DevelopersAdminService } from './developers.service';
import { UpdateDeveloperDto } from './dto/developer.dto';

@UseGuards(AdminAuthGuard)
@Controller('admin/developers')
export class DevelopersAdminController {
  constructor(private readonly developers: DevelopersAdminService) {}

  @Get()
  findAll() {
    return this.developers.findAll();
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeveloperDto,
  ) {
    return this.developers.update(id, dto);
  }
}
