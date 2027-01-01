import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Developer } from '../entities/developer.entity';
import { CurrentDeveloper } from './current-developer.decorator';
import { DeveloperAuthGuard } from './developer-auth.guard';
import { DeveloperRoutesService } from './developer-routes.service';
import { CreateDevRouteDto, UpdateDevRouteDto } from './dto/route.dto';

/** A developer's own routes — their API registered behind the gateway. */
@UseGuards(DeveloperAuthGuard)
@Controller('developer/routes')
export class DeveloperRoutesController {
  constructor(private readonly routes: DeveloperRoutesService) {}

  @Get()
  list(@CurrentDeveloper() dev: Developer) {
    return this.routes.list(dev.id);
  }

  @Post()
  create(@CurrentDeveloper() dev: Developer, @Body() dto: CreateDevRouteDto) {
    return this.routes.create(dev.id, dto);
  }

  @Patch(':id')
  update(
    @CurrentDeveloper() dev: Developer,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDevRouteDto,
  ) {
    return this.routes.update(dev.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentDeveloper() dev: Developer,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.routes.remove(dev.id, id);
  }
}
