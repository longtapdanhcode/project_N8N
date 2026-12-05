import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WebhookModule } from '../webhook/webhook.module';
import { AiModule } from '../ai/ai.module';
import { Student, StudentSchema } from '../student/schemas/student.schema';
import {
  AttendanceRecord,
  AttendanceRecordSchema,
  GradeRecord,
  GradeRecordSchema,
} from '../academic-warning/schemas/student-warning.schema';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';

@Module({
  imports: [
    WebhookModule,
    AiModule,
    MongooseModule.forFeature([
      { name: Student.name, schema: StudentSchema },
      { name: AttendanceRecord.name, schema: AttendanceRecordSchema },
      { name: GradeRecord.name, schema: GradeRecordSchema },
    ]),
  ],
  controllers: [AttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
