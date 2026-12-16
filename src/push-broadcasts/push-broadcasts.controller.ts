import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { PasswordProtected } from '../auth/password-protected.decorator';
import { ParseMongoIdPipe } from '../common/pipes/parse-mongo-id.pipe';
import { PushBroadcastsService, SendPushRequest } from './push-broadcasts.service';

/** The admin app: push an announcement to one device or to everyone. */
@Controller('admin/push')
@PasswordProtected()
export class PushBroadcastsController {
  constructor(private readonly service: PushBroadcastsService) {}

  /** How many devices "everyone" is. */
  @Get('devices')
  devices() {
    return this.service.deviceCount();
  }

  @Get('broadcasts')
  list() {
    return this.service.list();
  }

  /** { title, body, to } for one device, or { title, body, all: true } for everyone. */
  @Post('send')
  @HttpCode(200)
  send(@Body() body: SendPushRequest) {
    return this.service.send(body ?? {});
  }

  @Post('broadcasts/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseMongoIdPipe) id: string) {
    return this.service.cancel(id);
  }
}
