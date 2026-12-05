import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { escapeRegex } from '../../common/escape-regex';
import { Assignment } from './assignment.schema';
import { Submission } from './submission.schema';
import { Student, StudentDocument } from '../student/schemas/student.schema';

function parseCriteria(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (typeof raw === 'string') {
    const lines = raw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length > 20 || lines.some((s) => s.length > 1000)) {
      throw new BadRequestException(
        'Tiêu chí chấm tối đa 20 dòng, mỗi dòng tối đa 1000 ký tự.',
      );
    }
    return lines;
  }
  if (!Array.isArray(raw)) {
    throw new BadRequestException('criteria phải là danh sách chuỗi.');
  }
  const clean = raw
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter(Boolean);
  if (clean.length > 20 || clean.some((s) => s.length > 1000)) {
    throw new BadRequestException(
      'Tiêu chí chấm tối đa 20 dòng, mỗi dòng tối đa 1000 ký tự.',
    );
  }
  return clean;
}

function parseDueDate(raw: unknown): Date {
  if (typeof raw !== 'string' && !(raw instanceof Date)) {
    throw new BadRequestException('Vui lòng chọn thời hạn nộp bài (dueDate).');
  }
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException('Thời hạn nộp bài không hợp lệ.');
  }
  return d;
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return v;
  return '';
}

@Injectable()
export class AssignmentService {
  constructor(
    @InjectModel('Assignment')
    private readonly assignmentModel: Model<Assignment>,
    @InjectModel('Submission')
    private readonly submissionModel: Model<Submission>,
    @InjectModel(Student.name)
    private readonly studentModel: Model<StudentDocument>,
  ) {}

  private mapAssignment(doc: any, submissionCount = 0) {
    const dueIso = iso(doc.dueDate);
    const isPastDue = dueIso ? new Date(dueIso).getTime() < Date.now() : false;
    return {
      _id: String(doc._id),
      title: String(doc.title || ''),
      description: String(doc.description || ''),
      courseName: String(doc.courseName || ''),
      classId: String(doc.classId || ''),
      criteria: Array.isArray(doc.criteria) ? doc.criteria : [],
      dueDate: dueIso,
      allowLate: Boolean(doc.allowLate),
      isPastDue,
      createdBy: String(doc.createdBy || 'Giảng viên'),
      submissionCount,
      createdAt: iso(doc.createdAt),
      updatedAt: iso(doc.updatedAt),
    };
  }

  async list(query: {
    classId?: string;
    studentId?: string;
    search?: string;
    status?: string;
  } = {}) {
    const conditions: Record<string, unknown>[] = [];

    if (query.studentId?.trim()) {
      const student = await this.studentModel
        .findById(query.studentId.trim(), { class_name: 1 })
        .lean()
        .exec();
      const studentClass = student?.class_name?.trim() || '';
      conditions.push({
        $or: [
          { classId: '' },
          { classId: { $exists: false } },
          ...(studentClass ? [{ classId: studentClass }] : []),
        ],
      });
    } else if (query.classId?.trim()) {
      conditions.push({ classId: query.classId.trim() });
    }

    if (query.search?.trim()) {
      const q = query.search.trim().slice(0, 100);
      const regex = new RegExp(escapeRegex(q), 'i');
      conditions.push({
        $or: [{ title: regex }, { courseName: regex }, { classId: regex }],
      });
    }

    const now = new Date();
    const rawStatus = query.status?.trim().toUpperCase();
    if (rawStatus === 'OPEN') {
      conditions.push({ dueDate: { $gte: now } });
    } else if (rawStatus === 'CLOSED') {
      conditions.push({ dueDate: { $lt: now } });
    }

    const filter =
      conditions.length === 0
        ? {}
        : conditions.length === 1
          ? conditions[0]
          : { $and: conditions };

    const docs = await this.assignmentModel
      .find(filter)
      .sort({ dueDate: 1, createdAt: -1 })
      .limit(100)
      .lean()
      .exec();

    const ids = docs.map((d) => String(d._id));
    const counts = ids.length
      ? await this.submissionModel
          .aggregate([
            { $match: { assignmentId: { $in: ids } } },
            { $group: { _id: '$assignmentId', count: { $sum: 1 } } },
          ])
          .exec()
      : [];
    const countMap = new Map(counts.map((c: any) => [String(c._id), Number(c.count) || 0]));

    return {
      data: docs.map((d) => this.mapAssignment(d, countMap.get(String(d._id)) ?? 0)),
      total: docs.length,
    };
  }

  async findOne(id: string) {
    const doc = await this.assignmentModel.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Không tìm thấy bài tập đã giao.');
    return doc;
  }

  async create(body: any) {
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 300) {
      throw new BadRequestException(
        'Tên bài tập phải là chuỗi không rỗng, tối đa 300 ký tự.',
      );
    }
    const description =
      typeof body?.description === 'string' ? body.description.trim() : '';
    if (description.length > 10000) {
      throw new BadRequestException('Mô tả bài tập tối đa 10.000 ký tự.');
    }
    const courseName =
      typeof body?.courseName === 'string' ? body.courseName.trim().slice(0, 200) : '';
    const classId =
      typeof body?.classId === 'string' ? body.classId.trim().slice(0, 100) : '';
    const criteria = parseCriteria(body?.criteria);
    const dueDate = parseDueDate(body?.dueDate);
    const allowLate = Boolean(body?.allowLate);
    const createdBy =
      typeof body?.createdBy === 'string' && body.createdBy.trim()
        ? body.createdBy.trim().slice(0, 200)
        : 'Giảng viên';

    const doc = await this.assignmentModel.create({
      _id: randomUUID(),
      title,
      description,
      courseName,
      classId,
      criteria,
      dueDate,
      allowLate,
      createdBy,
    });

    return {
      success: true,
      assignment: this.mapAssignment(doc.toObject(), 0),
    };
  }

  async update(id: string, body: any) {
    const existing = await this.assignmentModel.findById(id).exec();
    if (!existing) throw new NotFoundException('Không tìm thấy bài tập đã giao.');

    if (body?.title !== undefined) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title || title.length > 300) {
        throw new BadRequestException(
          'Tên bài tập phải là chuỗi không rỗng, tối đa 300 ký tự.',
        );
      }
      existing.title = title;
    }
    if (body?.description !== undefined) {
      const desc = typeof body.description === 'string' ? body.description.trim() : '';
      if (desc.length > 10000) {
        throw new BadRequestException('Mô tả bài tập tối đa 10.000 ký tự.');
      }
      existing.description = desc;
    }
    if (body?.courseName !== undefined) {
      existing.courseName =
        typeof body.courseName === 'string' ? body.courseName.trim().slice(0, 200) : '';
    }
    if (body?.classId !== undefined) {
      existing.classId =
        typeof body.classId === 'string' ? body.classId.trim().slice(0, 100) : '';
    }
    if (body?.criteria !== undefined) {
      existing.criteria = parseCriteria(body.criteria);
    }
    if (body?.dueDate !== undefined) {
      existing.dueDate = parseDueDate(body.dueDate);
    }
    if (body?.allowLate !== undefined) {
      existing.allowLate = Boolean(body.allowLate);
    }

    const saved = await existing.save();
    const count = await this.submissionModel.countDocuments({ assignmentId: id }).exec();
    return {
      success: true,
      assignment: this.mapAssignment(saved.toObject(), count),
    };
  }

  async remove(id: string) {
    const deleted = await this.assignmentModel.findByIdAndDelete(id).lean().exec();
    if (!deleted) throw new NotFoundException('Không tìm thấy bài tập đã giao.');
    return { success: true, deletedId: id };
  }
}
