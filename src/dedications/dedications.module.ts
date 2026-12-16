import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Dedication, DedicationSchema } from '../schemas/dedication.schema';
import { AdminDedicationsController, DedicationsController } from './dedications.controller';
import { DedicationsService } from './dedications.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Dedication.name, schema: DedicationSchema }])],
  controllers: [DedicationsController, AdminDedicationsController],
  providers: [DedicationsService],
})
export class DedicationsModule {}
