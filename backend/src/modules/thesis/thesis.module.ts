import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Thesis, ThesisSchema } from './schemas/thesis.schema';
import { Student, StudentSchema } from '../student/schemas/student.schema';
import { ThesisService } from './thesis.service';
import {
  ThesisController,
  ThesisFeedbackController,
} from './thesis.controller';
import { WebhookModule } from '../webhook/webhook.module';
import { InternalApiGuard } from '../webhook/internal-api.guard';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [
    WebhookModule,
    AiModule,
    MongooseModule.forFeature([
      { name: Thesis.name, schema: ThesisSchema },
      { name: Student.name, schema: StudentSchema },
    ]),
  ],
  controllers: [ThesisController, ThesisFeedbackController],
  providers: [ThesisService, InternalApiGuard],
  exports: [MongooseModule, ThesisService],
})
export class ThesisModule {}
