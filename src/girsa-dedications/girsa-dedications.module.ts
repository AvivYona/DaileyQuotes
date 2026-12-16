import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GirsaDedication, GirsaDedicationSchema } from '../schemas/girsa-dedication.schema';
import { AdminGirsaDedicationsController, GirsaDedicationsController } from './girsa-dedications.controller';
import { GirsaDedicationsService } from './girsa-dedications.service';

/** Dedications of a day of learning in Girsa (a separate app from Emuna; see the schema). */
@Module({
  imports: [MongooseModule.forFeature([{ name: GirsaDedication.name, schema: GirsaDedicationSchema }])],
  controllers: [GirsaDedicationsController, AdminGirsaDedicationsController],
  providers: [GirsaDedicationsService],
})
export class GirsaDedicationsModule {}
