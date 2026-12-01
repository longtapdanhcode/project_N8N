import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import type { Connection } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  AttendanceRecord,
  AttendanceRecordSchema,
  GradeRecord,
  GradeRecordSchema,
} from '../src/modules/academic-warning/schemas/student-warning.schema';
import { SupabaseService } from '../src/modules/ai/supabase.service';
import { AttendanceController } from '../src/modules/attendance/attendance.controller';
import { AttendanceService } from '../src/modules/attendance/attendance.service';
import {
  Student,
  StudentSchema,
} from '../src/modules/student/schemas/student.schema';
import { StudentController } from '../src/modules/student/student.controller';
import { StudentService } from '../src/modules/student/student.service';
import { Thesis, ThesisSchema } from '../src/modules/thesis/schemas/thesis.schema';
import { ThesisController } from '../src/modules/thesis/thesis.controller';
import { ThesisService } from '../src/modules/thesis/thesis.service';
import { WebhookService } from '../src/modules/webhook/webhook.service';

describe('Literal search (HTTP)', () => {
  const database = 'vku-search-e2e-' + randomBytes(8).toString('hex');
  let app: INestApplication<App> | undefined;
  let connection: Connection | undefined;

  beforeAll(async () => {
    const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
    const { protocol, hostname } = new URL(uri);
    if (protocol !== 'mongodb:' || !['127.0.0.1', 'localhost'].includes(hostname)) {
      throw new Error('Search E2E requires a local MongoDB server.');
    }

    const module = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(uri, {
          dbName: database,
          retryAttempts: 1,
          serverSelectionTimeoutMS: 3000,
        }),
        MongooseModule.forFeature([
          { name: Student.name, schema: StudentSchema },
          { name: Thesis.name, schema: ThesisSchema },
          { name: GradeRecord.name, schema: GradeRecordSchema },
          { name: AttendanceRecord.name, schema: AttendanceRecordSchema },
        ]),
      ],
      controllers: [StudentController, AttendanceController, ThesisController],
      providers: [
        StudentService,
        AttendanceService,
        ThesisService,
        { provide: WebhookService, useValue: {} },
        { provide: SupabaseService, useValue: {} },
        { provide: ConfigService, useValue: {} },
      ],
    }).compile();

    connection = module.get<Connection>(getConnectionToken());
    app = module.createNestApplication();
    await app.init();

    await connection.model<Student>(Student.name).insertMany([
      {
        _id: '23IT+001',
        full_name: 'Sinh viên A.B',
        major: 'Ngành A.B',
        student_email: 'student-one@example.invalid',
        advisor_email: 'advisor@example.invalid',
      },
      {
        _id: '23ITZ001',
        full_name: 'Sinh viên AXB',
        major: 'Ngành AXB',
        student_email: 'student-two@example.invalid',
        advisor_email: 'advisor@example.invalid',
      },
    ]);
    await connection.model<Thesis>(Thesis.name).insertMany([
      { title: 'Đề tài A.B', studentId: '23IT+001' },
      { title: 'Đề tài AXB', studentId: '23ITZ001' },
    ]);
  }, 15000);

  afterAll(async () => {
    try {
      if (connection?.name === database) await connection.dropDatabase();
    } finally {
      await app?.close();
    }
  });

  function get(path: string) {
    if (!app) throw new Error('Search test app did not start.');
    return request(app.getHttpServer()).get(path);
  }

  it.each([
    ['/students', '('],
    ['/students', '['],
    ['/attendance/records', '['],
    ['/theses', '('],
  ])('returns an empty list for %s with literal %s', async (path, search) => {
    const response = await get(path).query({ search }).expect(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.total).toBe(0);
  });

  it.each([
    ['/students', 'search', 'a.b'],
    ['/students', 'search', '23it+'],
    ['/students', 'major', 'a.b'],
    ['/attendance/records', 'search', 'a.b'],
    ['/theses', 'search', 'a.b'],
  ])('matches literal text on %s using %s=%s', async (path, field, value) => {
    const response = await get(path).query({ [field]: value }).expect(200);
    expect(response.body.data.map((row: { studentId: string }) => row.studentId))
      .toEqual(['23IT+001']);
  });

  it.each([
    ['/students', 'search'],
    ['/students', 'major'],
    ['/attendance/records', 'search'],
    ['/theses', 'search'],
  ])('validates the %s %s filter at the boundary', async (path, field) => {
    await get(path).query({ [field]: 'a'.repeat(100) }).expect(200);
    await get(path).query({ [field]: 'a'.repeat(101) }).expect(400);
    await get(path + '?' + field + '=a&' + field + '=b').expect(400);
  });
});
