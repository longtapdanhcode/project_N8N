import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AssignmentProcessor } from './assignment.processor';
import { WebhookModule } from '../webhook/webhook.module';
import { MongooseModule } from '@nestjs/mongoose';
import { SubmissionSchema } from './submission.schema';
import { AssignmentSchema } from './assignment.schema';
import { SubmissionService } from './submission.service';
import { SubmissionListService } from './submission-list.service';
import { AssignmentService } from './assignment.service';
import { AssignmentController } from './assignment.controller';
import {
  Student,
  StudentSchema,
} from '../student/schemas/student.schema';
import {
  SubmissionController,
  SubmissionCallbackController,
} from './submission.controller';
import { InternalApiGuard } from '../webhook/internal-api.guard';
import { PushModule } from '../push/push.module';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'submission-queue',
    }),
    WebhookModule,
    PushModule,
    MongooseModule.forFeature([
      { name: 'Submission', schema: SubmissionSchema },
      { name: 'Assignment', schema: AssignmentSchema },
      { name: Student.name, schema: StudentSchema },
    ]),
  ],
  controllers: [
    SubmissionController,
    SubmissionCallbackController,
    AssignmentController,
  ],
  providers: [
    AssignmentProcessor,
    SubmissionService,
    SubmissionListService,
    AssignmentService,
    InternalApiGuard,
  ],
  exports: [BullModule],
})
export class AssignmentModule {}
