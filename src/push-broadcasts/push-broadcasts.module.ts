import { Module } from '@nestjs/common';
import { PushBroadcastsController } from './push-broadcasts.controller';
import { PushBroadcastsService } from './push-broadcasts.service';

@Module({
  controllers: [PushBroadcastsController],
  providers: [PushBroadcastsService],
})
export class PushBroadcastsModule {}
