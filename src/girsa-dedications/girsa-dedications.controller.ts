import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { PasswordProtected } from '../auth/password-protected.decorator';
import { ParseMongoIdPipe } from '../common/pipes/parse-mongo-id.pipe';
import { GirsaDedicationsService } from './girsa-dedications.service';

type WithAddress = { headers: Record<string, string | string[] | undefined>; ip?: string };

/** Public: Girsa's site (its calendar and requests) and the Girsa app (the day's dedication). */
@Controller('girsa/dedications')
export class GirsaDedicationsController {
  constructor(private readonly service: GirsaDedicationsService) {}

  @Get('calendar')
  calendar() {
    return this.service.calendar();
  }

  @Get('today')
  today(@Query('date') date?: string) {
    return this.service.ofDay(date);
  }

  @Post()
  @HttpCode(201)
  request(@Body() body: unknown, @Req() req: WithAddress) {
    const forwarded = req.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded ?? '').split(',')[0].trim();
    return this.service.request(body ?? {}, first || req.ip || '?');
  }
}

/** The admin app: approve a request once its payment arrived. */
@Controller('admin/girsa-dedications')
@PasswordProtected()
export class AdminGirsaDedicationsController {
  constructor(private readonly service: GirsaDedicationsService) {}

  @Get()
  list(@Query('scope') scope?: string) {
    return this.service.list(scope);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id', ParseMongoIdPipe) id: string) {
    return this.service.approve(id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@Param('id', ParseMongoIdPipe) id: string) {
    return this.service.reject(id);
  }

  /** Fix the line: a named one by { gender?, name?, parent? }, "other" by { text }. */
  @Patch(':id')
  update(@Param('id', ParseMongoIdPipe) id: string, @Body() body: unknown) {
    return this.service.update(id, body ?? {});
  }
}
