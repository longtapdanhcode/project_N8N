import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { escapeRegex } from '../../common/escape-regex';
import { readSearchFilter } from '../../common/search-filter';
import { Student } from './schemas/student.schema';
import { GradeRecord } from '../academic-warning/schemas/student-warning.schema';

export interface GradeListQuery {
  page?: string | number;
  pageSize?: string | number;
  search?: string;
  subject?: string;
  classId?: string;
  status?: string;
  sortBy?: string;
  sortOrder?: string;
}

const SORT_FIELDS: Record<string, string> = {
  studentId: 'student_id',
  subject: 'subject',
  score: 'score',
  credits: 'credits',
  updatedAt: 'updatedAt',
};

export function scoreToGradeMeta(score: number): {
  gpa4: number;
  letterGrade: string;
  passed: boolean;
} {
  if (score >= 8.5) return { gpa4: 4.0, letterGrade: 'A', passed: true };
  if (score >= 8.0) return { gpa4: 3.5, letterGrade: 'B+', passed: true };
  if (score >= 7.0) return { gpa4: 3.0, letterGrade: 'B', passed: true };
  if (score >= 6.5) return { gpa4: 2.5, letterGrade: 'C+', passed: true };
  if (score >= 5.5) return { gpa4: 2.0, letterGrade: 'C', passed: true };
  if (score >= 5.0) return { gpa4: 1.5, letterGrade: 'D+', passed: true };
  if (score >= 4.0) return { gpa4: 1.0, letterGrade: 'D', passed: true };
  return { gpa4: 0.0, letterGrade: 'F', passed: false };
}

function parseScore(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 10) {
    throw new BadRequestException('Điểm môn học phải nằm trong khoảng 0 đến 10');
  }
  return Math.round(value * 100) / 100;
}

function parseCredits(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 15) {
    throw new BadRequestException('Số tín chỉ phải là số nguyên từ 1 đến 15');
  }
  return value;
}

function parseText(raw: unknown, field: string, max: number): string {
  if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > max) {
    throw new BadRequestException(
      `${field} phải là chuỗi không rỗng, tối đa ${max} ký tự`,
    );
  }
  return raw.trim();
}

@Injectable()
export class GradeService {
  constructor(
    @InjectModel(GradeRecord.name)
    private readonly gradeModel: Model<GradeRecord>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<Student>,
  ) {}

  private async recalculateStudentGpa(studentId: string): Promise<number> {
    const records = await this.gradeModel
      .find({ student_id: studentId })
      .lean()
      .exec();

    let totalWeighted = 0;
    let totalCredits = 0;
    for (const r of records) {
      const credits = Number(r.credits) > 0 ? Number(r.credits) : 3;
      const { gpa4 } = scoreToGradeMeta(Number(r.score) || 0);
      totalWeighted += gpa4 * credits;
      totalCredits += credits;
    }

    const gpa =
      totalCredits > 0
        ? Number((totalWeighted / totalCredits).toFixed(2))
        : 0;

    await this.studentModel
      .updateOne({ _id: studentId }, { $set: { gpa } })
      .exec();

    return gpa;
  }

  private mapGradeRow(doc: any, student?: any) {
    const score = Number(doc.score ?? 0);
    const credits = Number(doc.credits ?? 3);
    const meta = scoreToGradeMeta(score);
    const updatedRaw = doc.updatedAt || doc.createdAt || doc.created_at;
    return {
      _id: String(doc._id),
      studentId: String(doc.student_id),
      studentName: student?.full_name ?? 'Chưa có họ tên',
      classId: student?.class_name ?? '',
      major: student?.major ?? '',
      studentGpa:
        typeof student?.gpa === 'number'
          ? Number(student.gpa.toFixed(2))
          : null,
      subject: doc.subject,
      score,
      credits,
      letterGrade: meta.letterGrade,
      gpa4: meta.gpa4,
      passed: meta.passed,
      updatedAt:
        updatedRaw instanceof Date
          ? updatedRaw.toISOString()
          : typeof updatedRaw === 'string'
            ? updatedRaw
            : '',
    };
  }

  async getSubjects(): Promise<string[]> {
    const subjects = await this.gradeModel.distinct('subject').exec();
    return subjects.filter((s): s is string => typeof s === 'string' && !!s.trim()).sort();
  }

  async list(query: GradeListQuery = {}) {
    const page = Math.max(1, Math.floor(Number(query.page)) || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Math.floor(Number(query.pageSize)) || 20),
    );
    const search = readSearchFilter(query.search) ?? '';
    const subject =
      typeof query.subject === 'string' ? query.subject.trim() : '';
    const classId =
      typeof query.classId === 'string' ? query.classId.trim() : '';
    const rawStatus =
      typeof query.status === 'string' ? query.status.trim().toUpperCase() : '';
    const status =
      rawStatus && rawStatus !== 'ALL' ? rawStatus : undefined;
    if (status && !['PASSED', 'FAILED'].includes(status)) {
      throw new BadRequestException('status phải là ALL, PASSED hoặc FAILED');
    }

    const sortBy = query.sortBy || 'studentId';
    if (!SORT_FIELDS[sortBy]) {
      throw new BadRequestException('sortBy không hợp lệ');
    }
    if (query.sortOrder && !['asc', 'desc'].includes(query.sortOrder)) {
      throw new BadRequestException('sortOrder phải là asc hoặc desc');
    }
    const sort: Record<string, 1 | -1> = {
      [SORT_FIELDS[sortBy]]: query.sortOrder === 'desc' ? -1 : 1,
      _id: 1,
    };

    const conditions: Record<string, unknown>[] = [];

    if (subject) {
      conditions.push({ subject });
    }

    if (status === 'PASSED') {
      conditions.push({ score: { $gte: 4 } });
    } else if (status === 'FAILED') {
      conditions.push({ score: { $lt: 4 } });
    }

    if (classId) {
      const inClass = await this.studentModel
        .find({ class_name: classId }, { _id: 1 })
        .lean()
        .exec();
      conditions.push({
        student_id: { $in: inClass.map((s) => String(s._id)) },
      });
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const matchedStudents = await this.studentModel
        .find(
          { $or: [{ _id: regex }, { full_name: regex }, { class_name: regex }] },
          { _id: 1 },
        )
        .limit(500)
        .lean()
        .exec();
      conditions.push({
        $or: [
          { student_id: regex },
          { subject: regex },
          ...(matchedStudents.length
            ? [{ student_id: { $in: matchedStudents.map((s) => String(s._id)) } }]
            : []),
        ],
      });
    }

    const filter =
      conditions.length === 0
        ? {}
        : conditions.length === 1
          ? conditions[0]
          : { $and: conditions };

    const [total, docs] = await Promise.all([
      this.gradeModel.countDocuments(filter).exec(),
      this.gradeModel
        .find(filter)
        .sort(sort)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean()
        .exec(),
    ]);

    const studentIds = [...new Set(docs.map((d) => String(d.student_id)))];
    const students = studentIds.length
      ? await this.studentModel
          .find(
            { _id: { $in: studentIds } },
            { full_name: 1, class_name: 1, major: 1, gpa: 1 },
          )
          .lean()
          .exec()
      : [];
    const studentMap = new Map(students.map((s) => [String(s._id), s]));

    return {
      data: docs.map((d) => this.mapGradeRow(d, studentMap.get(String(d.student_id)))),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async upsertGrade(body: any) {
    const studentId = parseText(body?.studentId, 'studentId', 100);
    const subject = parseText(body?.subject, 'subject', 200);
    const score = parseScore(body?.score);
    const credits =
      body?.credits === undefined || body?.credits === null || body?.credits === ''
        ? 3
        : parseCredits(body.credits);

    const student = await this.studentModel.findById(studentId).lean().exec();
    if (!student) {
      throw new NotFoundException(`Không tìm thấy sinh viên "${studentId}"`);
    }

    const existing = await this.gradeModel
      .findOne({ student_id: studentId, subject })
      .exec();

    let saved: any;
    let action: 'created' | 'updated';
    if (existing) {
      existing.score = score;
      existing.credits = credits;
      saved = await existing.save();
      action = 'updated';
    } else {
      saved = await this.gradeModel.create({
        student_id: studentId,
        subject,
        score,
        credits,
      });
      action = 'created';
    }

    const studentGpa = await this.recalculateStudentGpa(studentId);
    return {
      success: true,
      action,
      grade: this.mapGradeRow(saved.toObject(), { ...student, gpa: studentGpa }),
    };
  }

  async updateGrade(id: string, body: any) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID bản ghi điểm không hợp lệ');
    }

    const existing = await this.gradeModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException('Không tìm thấy bản ghi điểm');
    }

    if (body?.score === undefined && body?.credits === undefined && body?.subject === undefined) {
      throw new BadRequestException('Cần cung cấp ít nhất một trường để cập nhật');
    }

    if (body?.score !== undefined) {
      existing.score = parseScore(body.score);
    }
    if (body?.credits !== undefined) {
      existing.credits = parseCredits(body.credits);
    }
    if (body?.subject !== undefined) {
      existing.subject = parseText(body.subject, 'subject', 200);
    }

    const saved = await existing.save();
    const studentGpa = await this.recalculateStudentGpa(existing.student_id);
    const student = await this.studentModel
      .findById(existing.student_id, { full_name: 1, class_name: 1, major: 1, gpa: 1 })
      .lean()
      .exec();

    return {
      success: true,
      grade: this.mapGradeRow(saved.toObject(), {
        ...(student ?? {}),
        gpa: studentGpa,
      }),
    };
  }

  async deleteGrade(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID bản ghi điểm không hợp lệ');
    }

    const deleted = await this.gradeModel.findByIdAndDelete(id).lean().exec();
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy bản ghi điểm');
    }

    const studentGpa = await this.recalculateStudentGpa(String(deleted.student_id));
    return {
      success: true,
      deletedId: id,
      studentId: String(deleted.student_id),
      studentGpa,
    };
  }
}
