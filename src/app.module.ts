import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthorsModule } from './authors/authors.module';
import { QuotesModule } from './quotes/quotes.module';
import { BackgroundsModule } from './backgrounds/backgrounds.module';
import { AppConfigModule } from './app-config/app-config.module';
import { DedicationsModule } from './dedications/dedications.module';
import { GirsaDedicationsModule } from './girsa-dedications/girsa-dedications.module';
import { PushBroadcastsModule } from './push-broadcasts/push-broadcasts.module';
import { databaseConfig } from './config/database.config';

@Module({
  imports: [
    MongooseModule.forRoot(databaseConfig.uri, {
      connectionFactory: (connection) => {
        connection.on('connected', () => {
          console.log('MongoDB connected successfully');
        });
        connection.on('error', (error) => {
          console.error('MongoDB connection error:', error);
        });
        return connection;
      },
    }),
    AuthorsModule,
    QuotesModule,
    BackgroundsModule,
    AppConfigModule,
    DedicationsModule,
    GirsaDedicationsModule,
    PushBroadcastsModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
