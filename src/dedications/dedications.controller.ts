import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { PasswordProtected } from '../auth/password-protected.decorator';
import { ParseMongoIdPipe } from '../common/pipes/parse-mongo-id.pipe';
import { DedicationRequest, DedicationsService } from './dedications.service';

/** Public: the site's calendar and requests, and the app's dedication of the day. */
@Controller('dedications')
export class DedicationsController {
  constructor(private readonly service: DedicationsService) {}

  @Get('calendar')
  calendar(@Query('from') from?: string, @Query('to') to?: string) {
    return this.service.calendar(from, to);
  }

  @Get('today')
  today(@Query('date') date?: string) {
    return this.service.ofDay(date);
  }

  @Post()
  @HttpCode(201)
  request(@Body() body: DedicationRequest) {
    return this.service.request(body ?? {});
  }
}

/** The admin app: approve a request once its payment arrived. */
@Controller('admin/dedications')
@PasswordProtected()
export class AdminDedicationsController {
  constructor(private readonly service: DedicationsService) {}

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

  @Patch(':id')
  update(@Param('id', ParseMongoIdPipe) id: string, @Body() body: { text?: unknown }) {
    return this.service.updateText(id, body ?? {});
  }
}
