import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Model } from 'mongoose';
import { Queue } from 'bullmq';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Submission } from './submission.schema';
import { Assignment } from './assignment.schema';
import {
  decodeFilename,
  extractText,
  MAX_UPLOAD_BYTES,
} from '../document/file-text';

const SUBMISSIONS_UPLOAD_DIR = path.resolve(
  process.cwd(),
  'uploads',
  'submissions',
);
const PLAIN_TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.py',
  '.js',
  '.ts',
  '.tsx',
  '.jsx',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.cs',
  '.go',
  '.rs',
  '.html',
  '.css',
  '.json',
  '.sql',
  '.csv',
  '.xml',
  '.yaml',
  '.yml',
]);
const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  ...PLAIN_TEXT_EXTENSIONS,
]);
const MAX_SUBMISSION_CONTENT_CHARS = 30_000;

export function requiredText(
  value: unknown,
  field: string,
  max = 30000,
): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new BadRequestException(
      `${field} phải là chuỗi không rỗng, tối đa ${max} ký tự`,
    );
  }
  return value.trim();
}

@Injectable()
export class SubmissionService {
  constructor(
    @InjectModel('Submission') private readonly model: Model<Submission>,
    @InjectQueue('submission-queue') private readonly queue: Queue,
    @Optional()
    @InjectModel('Assignment')
    private readonly assignmentModel?: Model<Assignment>,
  ) {}

  private async resolveAssignmentContext(body: any): Promise<{
    assignmentId: string;
    assignmentTitle: string;
    courseName: string;
    criteria: string[];
    dueDate?: Date;
    submittedLate: boolean;
  }> {
    const rawAssignmentId =
      typeof body?.assignmentId === 'string' ? body.assignmentId.trim() : '';
    let criteria: string[] = [];
    if (typeof body?.criteria === 'string' && body.criteria.trim()) {
      try {
        const parsed = JSON.parse(body.criteria);
        criteria = Array.isArray(parsed) ? parsed : [];
      } catch {
        criteria = body.criteria
          .split('\n')
          .map((s: string) => s.trim())
          .filter(Boolean);
      }
    } else if (Array.isArray(body?.criteria)) {
      criteria = body.criteria;
    }

    if (
      criteria.length > 20 ||
      criteria.some((c) => typeof c !== 'string' || c.length > 1000)
    ) {
      throw new BadRequestException(
        'criteria phải là danh sách tối đa 20 tiêu chí',
      );
    }

    if (!rawAssignmentId) {
      const assignmentTitle = requiredText(
        body?.assignmentTitle,
        'assignmentTitle',
        300,
      );
      return {
        assignmentId: '',
        assignmentTitle,
        courseName:
          typeof body?.courseName === 'string'
            ? body.courseName.trim().slice(0, 200)
            : '',
        criteria,
        submittedLate: false,
      };
    }

    if (!this.assignmentModel) {
      throw new BadRequestException('Hệ thống chưa bật quản lý bài tập được giao.');
    }
    const assignment = await this.assignmentModel
      .findById(rawAssignmentId)
      .lean()
      .exec();
    if (!assignment) {
      throw new NotFoundException('Không tìm thấy bài tập đã giao.');
    }

    const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : undefined;
    const isPastDue = dueDate ? dueDate.getTime() < Date.now() : false;
    if (isPastDue && !assignment.allowLate) {
      throw new BadRequestException(
        'Đã quá thời hạn nộp bài tập này. Liên hệ giảng viên nếu cần mở nộp trễ.',
      );
    }

    return {
      assignmentId: String(assignment._id),
      assignmentTitle: assignment.title,
      courseName: assignment.courseName || '',
      criteria:
        Array.isArray(assignment.criteria) && assignment.criteria.length > 0
          ? assignment.criteria
          : criteria,
      dueDate,
      submittedLate: isPastDue,
    };
  }

  async submit(body: any) {
    const studentId = requiredText(body?.studentId, 'studentId', 100);
    const content = requiredText(body?.content, 'content');
    const ctx = await this.resolveAssignmentContext(body);
    const submissionId = randomUUID();
    const readToken = randomBytes(32).toString('hex');
    const readTokenHash = createHash('sha256').update(readToken).digest('hex');
    await this.model.create({
      _id: submissionId,
      studentId,
      assignmentId: ctx.assignmentId,
      courseName: ctx.courseName,
      assignmentTitle: ctx.assignmentTitle,
      content,
      criteria: ctx.criteria,
      dueDate: ctx.dueDate,
      submittedLate: ctx.submittedLate,
      readTokenHash,
    });
    try {
      await this.queue.add(
        'evaluate-submission',
        { submissionId, studentId, assignmentTitle: ctx.assignmentTitle },
        {
          jobId: submissionId,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
    } catch (error) {
      await this.model.updateOne(
        { _id: submissionId },
        { $set: { status: 'QUEUE_FAILED' } },
      );
      throw error;
    }
    return {
      submissionId,
      status: 'QUEUED',
      readToken,
      assignmentId: ctx.assignmentId || undefined,
      assignmentTitle: ctx.assignmentTitle,
      submittedLate: ctx.submittedLate,
    };
  }

  async submitFile(file: Express.Multer.File | undefined, body: any) {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('Vui lòng chọn 1 tệp bài tập để nộp.');
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new BadRequestException(
        'Tệp bài tập vượt quá giới hạn 10 MB. Vui lòng nén hoặc chia nhỏ nội dung.',
      );
    }

    const fileName = decodeFilename(file.originalname || 'bai-nop.txt').trim();
    const ext = fileName.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? '';
    if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        'Định dạng tệp chưa hỗ trợ. Hãy nộp .pdf, .docx, .txt, .md hoặc tệp mã nguồn (.py, .js, .ts, .java, .c, .cpp, .html, .css, .sql, .json).',
      );
    }

    const studentId = requiredText(body?.studentId, 'studentId', 100);
    const ctx = await this.resolveAssignmentContext(body);
    const note =
      typeof body?.content === 'string' ? body.content.trim().slice(0, 5000) : '';

    // Trích xuất văn bản từ tệp để AI chấm điểm ngay qua workflow hiện có.
    let extractedText = '';
    if (ext === '.pdf' || ext === '.docx' || ext === '.txt' || ext === '.md') {
      const extracted = await extractText(fileName, file.buffer);
      extractedText = extracted.text;
    } else {
      if (file.buffer.includes(0)) {
        throw new BadRequestException(
          'Tệp tải lên có dữ liệu nhị phân, không đọc được nội dung văn bản để AI chấm.',
        );
      }
      extractedText = file.buffer
        .toString('utf-8')
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .trim();
      if (!extractedText) {
        throw new BadRequestException('Tệp tải lên không có nội dung.');
      }
    }

    const combinedRaw = [
      `[Tệp bài nộp: ${fileName} (${(file.size / 1024).toFixed(1)} KB)]`,
      note ? `[Ghi chú sinh viên]\n${note}` : '',
      extractedText,
    ]
      .filter(Boolean)
      .join('\n\n');

    const content =
      combinedRaw.length > MAX_SUBMISSION_CONTENT_CHARS
        ? `${combinedRaw.slice(0, MAX_SUBMISSION_CONTENT_CHARS - 60)}\n\n[Nội dung đã được rút gọn ở mức 30.000 ký tự để AI đánh giá]`
        : combinedRaw;

    const submissionId = randomUUID();
    const readToken = randomBytes(32).toString('hex');
    const readTokenHash = createHash('sha256').update(readToken).digest('hex');

    await mkdir(SUBMISSIONS_UPLOAD_DIR, { recursive: true });
    const storedName = `${submissionId}${ext}`;
    const fullPath = path.join(SUBMISSIONS_UPLOAD_DIR, storedName);
    await writeFile(fullPath, file.buffer);

    await this.model.create({
      _id: submissionId,
      studentId,
      assignmentId: ctx.assignmentId,
      courseName: ctx.courseName,
      assignmentTitle: ctx.assignmentTitle,
      content,
      criteria: ctx.criteria,
      dueDate: ctx.dueDate,
      submittedLate: ctx.submittedLate,
      attachment: {
        fileName,
        mimeType: file.mimetype || 'application/octet-stream',
        sizeBytes: file.size,
        storagePath: storedName,
      },
      readTokenHash,
    });

    try {
      await this.queue.add(
        'evaluate-submission',
        { submissionId, studentId, assignmentTitle: ctx.assignmentTitle },
        {
          jobId: submissionId,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
    } catch (error) {
      await this.model.updateOne(
        { _id: submissionId },
        { $set: { status: 'QUEUE_FAILED' } },
      );
      throw error;
    }

    return {
      submissionId,
      status: 'QUEUED',
      readToken,
      assignmentId: ctx.assignmentId || undefined,
      assignmentTitle: ctx.assignmentTitle,
      submittedLate: ctx.submittedLate,
      attachment: {
        fileName,
        mimeType: file.mimetype || 'application/octet-stream',
        sizeBytes: file.size,
      },
    };
  }

  async getAttachmentFile(id: string): Promise<{
    fileName: string;
    mimeType: string;
    buffer: Buffer;
  }> {
    const doc = await this.model.findById(id).lean().exec();
    if (!doc || !doc.attachment?.storagePath) {
      throw new NotFoundException('Bài nộp này không có tệp đính kèm.');
    }
    const safeName = path.basename(doc.attachment.storagePath);
    const fullPath = path.resolve(SUBMISSIONS_UPLOAD_DIR, safeName);
    if (!fullPath.startsWith(SUBMISSIONS_UPLOAD_DIR)) {
      throw new BadRequestException('Đường dẫn tệp không hợp lệ.');
    }
    try {
      const buffer = await readFile(fullPath);
      return {
        fileName: doc.attachment.fileName || safeName,
        mimeType: doc.attachment.mimeType || 'application/octet-stream',
        buffer,
      };
    } catch {
      throw new NotFoundException('Không tìm thấy tệp bài nộp trên máy chủ.');
    }
  }

  async listForStudent(studentIdRaw: string) {
    const studentId = requiredText(studentIdRaw, 'studentId', 100);
    const docs = await this.model
      .find({ studentId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean()
      .exec();

    return {
      data: docs.map((doc: any) => ({
        submissionId: String(doc._id),
        assignmentId: doc.assignmentId || '',
        courseName: doc.courseName || '',
        title: doc.assignmentTitle,
        studentId: String(doc.studentId),
        status: doc.status,
        submittedLate: Boolean(doc.submittedLate),
        attachment: doc.attachment?.fileName
          ? {
              fileName: doc.attachment.fileName,
              mimeType: doc.attachment.mimeType || 'application/octet-stream',
              sizeBytes: Number(doc.attachment.sizeBytes) || 0,
            }
          : null,
        feedback: doc.feedback ?? null,
        teacherReview:
          doc.teacherReview && typeof doc.teacherReview.score === 'number'
            ? {
                score: doc.teacherReview.score,
                comment: doc.teacherReview.comment ?? '',
                reviewerName: doc.teacherReview.reviewerName ?? 'Giảng viên',
                reviewedAt:
                  doc.teacherReview.reviewedAt instanceof Date
                    ? doc.teacherReview.reviewedAt.toISOString()
                    : doc.teacherReview.reviewedAt ?? '',
              }
            : null,
        createdAt:
          doc.createdAt instanceof Date
            ? doc.createdAt.toISOString()
            : doc.createdAt ?? '',
      })),
    };
  }

  async result(id: string, token: unknown) {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token))
      throw new UnauthorizedException();
    const readTokenHash = createHash('sha256').update(token).digest('hex');
    const doc = await this.model
      .findOne({ _id: id, readTokenHash })
      .lean()
      .exec();
    if (!doc) throw new UnauthorizedException();
    return {
      submissionId: id,
      status: doc.status,
      feedback: doc.feedback,
      teacherReview: doc.teacherReview ?? null,
      notification: doc.notification,
    };
  }

  async find(id: string) {
    const doc = await this.model.findById(id).lean().exec();
    if (!doc) throw new NotFoundException('Không tìm thấy bài nộp');
    return { ...doc, submissionId: doc._id };
  }

  async saveFeedback(id: string, body: any) {
    const feedback = body?.feedback;
    const summary = requiredText(feedback?.summary, 'feedback.summary');
    if (
      typeof feedback?.score !== 'number' ||
      !Number.isFinite(feedback.score) ||
      feedback.score < 0 ||
      feedback.score > 10
    ) {
      throw new BadRequestException('Điểm phải nằm trong khoảng 0 đến 10');
    }
    for (const key of ['strengths', 'weaknesses', 'suggestions']) {
      if (
        !Array.isArray(feedback[key]) ||
        feedback[key].length > 50 ||
        feedback[key].some(
          (v: unknown) => typeof v !== 'string' || v.length > 3000,
        )
      ) {
        throw new BadRequestException(`feedback.${key} không hợp lệ`);
      }
    }
    const studentId = requiredText(body?.studentId, 'studentId', 100);
    const model = requiredText(body?.model, 'model', 100);
    const doc = await this.find(id);
    if (body.submissionId !== id || doc.studentId !== studentId)
      throw new BadRequestException('ID bài nộp/sinh viên không khớp');
    await this.model.updateOne(
      { _id: id },
      {
        $set: {
          status: 'COMPLETED',
          model,
          feedback: {
            summary,
            score: feedback.score,
            strengths: feedback.strengths,
            weaknesses: feedback.weaknesses,
            suggestions: feedback.suggestions,
          },
        },
      },
    );
    return { success: true, submissionId: id };
  }

  async reviewSubmission(id: string, body: any) {
    const rawScore = Number(body?.score);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 10) {
      throw new BadRequestException('Điểm chốt phải nằm trong khoảng 0 đến 10');
    }
    const score = Math.round(rawScore * 100) / 100;

    let comment = '';
    if (body?.comment !== undefined && body?.comment !== null) {
      if (typeof body.comment !== 'string' || body.comment.length > 5000) {
        throw new BadRequestException(
          'Nhận xét giảng viên phải là chuỗi tối đa 5000 ký tự',
        );
      }
      comment = body.comment.trim();
    }

    let reviewerName = 'Giảng viên';
    if (body?.reviewerName !== undefined && body?.reviewerName !== null) {
      if (
        typeof body.reviewerName !== 'string' ||
        body.reviewerName.length > 200
      ) {
        throw new BadRequestException('Tên giảng viên không hợp lệ');
      }
      if (body.reviewerName.trim()) {
        reviewerName = body.reviewerName.trim();
      }
    }

    await this.find(id);
    const reviewedAt = new Date();
    const teacherReview = {
      score,
      comment,
      reviewerName,
      reviewedAt,
    };

    await this.model.updateOne({ _id: id }, { $set: { teacherReview } });

    return {
      success: true,
      submissionId: id,
      teacherReview: {
        ...teacherReview,
        reviewedAt: reviewedAt.toISOString(),
      },
    };
  }

  async notify(body: any) {
    return (await this.recordNotification(body)).response;
  }

  /**
   * Lưu thông báo kết quả và cho biết có phải lần đầu không, kèm dữ liệu để gửi
   * thông báo đẩy. n8n gọi lại nhiều lần thì chỉ lần đầu có `firstTime: true`.
   */
  async recordNotification(body: any) {
    const id = requiredText(body?.submissionId, 'submissionId', 100);
    const doc = await this.find(id);
    if (body.studentId !== doc.studentId)
      throw new BadRequestException('studentId không khớp');
    if (doc.status !== 'COMPLETED' || !doc.feedback)
      throw new ConflictException('Chưa lưu nhận xét bài nộp');
    const firstTime = !doc.notification;
    // Persist one notification per submission so repeated n8n calls do not create duplicates.
    await this.model.updateOne(
      { _id: id },
      {
        $set: {
          notification: {
            status: 'COMPLETED',
            score: doc.feedback.score,
            summary: doc.feedback.summary,
          },
        },
      },
    );
    return {
      response: { success: true, submissionId: id, notificationSaved: true },
      firstTime,
      studentId: doc.studentId,
      assignmentTitle: doc.assignmentTitle,
      score: doc.feedback.score,
    };
  }
}
