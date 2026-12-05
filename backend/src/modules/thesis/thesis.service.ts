import { escapeRegex } from '../../common/escape-regex';
import { readSearchFilter } from '../../common/search-filter';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WebhookService } from '../webhook/webhook.service';
import { GeminiService } from '../ai/gemini.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  MilestoneStatus,
  Thesis,
  ThesisFileAttachment,
} from './schemas/thesis.schema';
import { Student, StudentDocument } from '../student/schemas/student.schema';
import {
  decodeFilename,
  extractText,
  MAX_UPLOAD_BYTES,
} from '../document/file-text';

const THESIS_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'theses');
const ALLOWED_THESIS_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  '.pptx',
  '.zip',
  '.rar',
]);

export type ThesisFileKind = 'outline' | 'report';

export class ThesisFilterDto {
  search?: string;
  advisorId?: string;
  defenseStatus?: string;
  page?: number | string;
  pageSize?: number | string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

function sanitizeFileMeta(file?: ThesisFileAttachment | null) {
  if (!file || !file.fileName) return null;
  return {
    fileName: file.fileName,
    mimeType: file.mimeType || 'application/octet-stream',
    sizeBytes: Number(file.sizeBytes) || 0,
    hasExtractedText: Boolean(file.extractedText),
    aiReview:
      file.aiReview && file.aiReview.summary
        ? {
            summary: file.aiReview.summary,
            score: Number(file.aiReview.score ?? 0),
            strengths: Array.isArray(file.aiReview.strengths)
              ? file.aiReview.strengths
              : [],
            weaknesses: Array.isArray(file.aiReview.weaknesses)
              ? file.aiReview.weaknesses
              : [],
            suggestions: Array.isArray(file.aiReview.suggestions)
              ? file.aiReview.suggestions
              : [],
            evaluatedAt:
              file.aiReview.evaluatedAt instanceof Date
                ? file.aiReview.evaluatedAt.toISOString()
                : typeof file.aiReview.evaluatedAt === 'string'
                  ? file.aiReview.evaluatedAt
                  : '',
          }
        : null,
    uploadedAt:
      file.uploadedAt instanceof Date
        ? file.uploadedAt.toISOString()
        : typeof file.uploadedAt === 'string'
          ? file.uploadedAt
          : '',
  };
}

function sanitizeThesis(doc: any) {
  if (!doc) return doc;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    ...plain,
    _id: String(plain._id),
    courseName: plain.courseName || '',
    outlineFile: sanitizeFileMeta(plain.outlineFile),
    reportFile: sanitizeFileMeta(plain.reportFile),
  };
}

@Injectable()
export class ThesisService {
  private readonly logger = new Logger(ThesisService.name);

  constructor(
    @InjectModel(Thesis.name)
    private readonly thesisModel: Model<Thesis>,
    private readonly webhook: WebhookService,
    private readonly config: ConfigService,
    @Optional()
    @InjectModel(Student.name)
    private readonly studentModel?: Model<StudentDocument>,
    @Optional()
    private readonly gemini?: GeminiService,
  ) {}

  async findAll(options: ThesisFilterDto = {}) {
    const page = Math.max(1, Number(options.page || 1));
    const pageSize = Math.max(1, Number(options.pageSize || 20));
    const query: Record<string, any> = {};

    const q = readSearchFilter(options.search);
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      query.$or = [
        { title: regex },
        { courseName: regex },
        { studentId: regex },
        { studentName: regex },
        { advisorName: regex },
      ];
    }

    if (options.advisorId) {
      query.advisorId = options.advisorId.trim();
    }

    if (options.defenseStatus) {
      query.defenseStatus = options.defenseStatus.trim();
    }

    const sortField = options.sortBy || 'createdAt';
    const sortDirection =
      options.sortOrder === 'asc'
        ? 1
        : options.sortOrder === 'desc'
          ? -1
          : -1;
    const sortOptions: Record<string, any> = { [sortField]: sortDirection };

    const total = await this.thesisModel.countDocuments(query);
    const skip = (page - 1) * pageSize;

    const docs = await this.thesisModel
      .find(query)
      .sort(sortOptions)
      .skip(skip)
      .limit(pageSize)
      .lean()
      .exec();

    return {
      data: docs.map((d) => sanitizeThesis(d)),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async createThesis(body: any) {
    const studentId =
      typeof body?.studentId === 'string' ? body.studentId.trim() : '';
    if (!studentId || studentId.length > 100) {
      throw new BadRequestException('Vui lòng nhập MSSV hợp lệ.');
    }

    const courseName =
      typeof body?.courseName === 'string' ? body.courseName.trim() : '';
    if (!courseName || courseName.length > 200) {
      throw new BadRequestException(
        'Vui lòng nhập tên học phần / môn đồ án (tối đa 200 ký tự).',
      );
    }

    const rawTitle =
      typeof body?.title === 'string' ? body.title.trim() : '';
    if (rawTitle.length > 300) {
      throw new BadRequestException('Tên đề tài tối đa 300 ký tự.');
    }
    const title = rawTitle || 'Chưa đăng ký tên đề tài';

    const description =
      typeof body?.description === 'string'
        ? body.description.trim().slice(0, 5000)
        : '';

    let studentName =
      typeof body?.studentName === 'string' ? body.studentName.trim() : '';
    let department =
      typeof body?.department === 'string' ? body.department.trim() : '';

    if (this.studentModel) {
      const student = await this.studentModel.findById(studentId).lean().exec();
      if (!student) {
        throw new NotFoundException(`Không tìm thấy sinh viên "${studentId}".`);
      }
      if (!studentName) studentName = student.full_name || '';
      if (!department) department = student.department || '';
    }

    const advisorName =
      typeof body?.advisorName === 'string' && body.advisorName.trim()
        ? body.advisorName.trim().slice(0, 200)
        : 'Giảng viên hướng dẫn';
    const advisorId =
      typeof body?.advisorId === 'string' ? body.advisorId.trim().slice(0, 100) : '';

    const now = Date.now();
    const defaultMilestones = [
      {
        title: 'Đăng ký đề tài & Nộp đề cương',
        deadline: new Date(now + 14 * 86400_000),
        status: MilestoneStatus.PENDING,
      },
      {
        title: 'Phân tích thiết kế & Triển khai',
        deadline: new Date(now + 45 * 86400_000),
        status: MilestoneStatus.PENDING,
      },
      {
        title: 'Nộp báo cáo hoàn chỉnh & Bảo vệ',
        deadline: new Date(now + 75 * 86400_000),
        status: MilestoneStatus.PENDING,
      },
    ];

    let milestones = defaultMilestones;
    if (Array.isArray(body?.milestones) && body.milestones.length > 0) {
      if (body.milestones.length > 12) {
        throw new BadRequestException('Tối đa 12 mốc tiến độ cho một đồ án.');
      }
      milestones = body.milestones.map((m: any, idx: number) => {
        const mTitle =
          typeof m?.title === 'string' ? m.title.trim() : '';
        if (!mTitle || mTitle.length > 200) {
          throw new BadRequestException(`Tên mốc #${idx + 1} không hợp lệ.`);
        }
        const dl = m?.deadline ? new Date(m.deadline) : new Date(now + (idx + 1) * 14 * 86400_000);
        if (Number.isNaN(dl.getTime())) {
          throw new BadRequestException(`Hạn chót mốc #${idx + 1} không hợp lệ.`);
        }
        return {
          title: mTitle,
          deadline: dl,
          status: MilestoneStatus.PENDING,
        };
      });
    }

    const created = await this.thesisModel.create({
      title,
      courseName,
      description,
      studentId,
      studentName: studentName || studentId,
      advisorId,
      advisorName,
      department,
      progressPercent: 0,
      defenseStatus: 'NOT_ELIGIBLE',
      milestones,
    });

    return {
      success: true,
      thesis: sanitizeThesis(created),
    };
  }

  async updateThesisDetails(thesisId: string, body: any) {
    if (!isValidObjectId(thesisId)) {
      throw new BadRequestException('ID đồ án không hợp lệ.');
    }
    const thesis = await this.thesisModel.findById(thesisId).exec();
    if (!thesis) {
      throw new NotFoundException(`Không tìm thấy đồ án "${thesisId}".`);
    }

    let changed = false;
    if (body?.title !== undefined) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title || title.length > 300) {
        throw new BadRequestException(
          'Tên đề tài đồ án phải không rỗng và tối đa 300 ký tự.',
        );
      }
      thesis.title = title;
      changed = true;
    }

    if (body?.description !== undefined) {
      if (typeof body.description !== 'string' || body.description.length > 5000) {
        throw new BadRequestException('Mô tả đồ án tối đa 5.000 ký tự.');
      }
      thesis.description = body.description.trim();
      changed = true;
    }

    if (body?.courseName !== undefined) {
      const courseName =
        typeof body.courseName === 'string' ? body.courseName.trim() : '';
      if (!courseName || courseName.length > 200) {
        throw new BadRequestException(
          'Tên học phần / môn đồ án phải không rỗng và tối đa 200 ký tự.',
        );
      }
      thesis.courseName = courseName;
      changed = true;
    }

    if (body?.department !== undefined) {
      if (typeof body.department !== 'string' || body.department.length > 200) {
        throw new BadRequestException('Tên khoa/bộ môn tối đa 200 ký tự.');
      }
      thesis.department = body.department.trim();
      changed = true;
    }

    if (!changed) {
      throw new BadRequestException('Không có thông tin nào cần cập nhật.');
    }

    const saved = await thesis.save();
    return {
      success: true,
      thesis: sanitizeThesis(saved),
    };
  }

  async uploadThesisFile(
    thesisId: string,
    kindRaw: string,
    file: Express.Multer.File | undefined,
  ) {
    if (!isValidObjectId(thesisId)) {
      throw new BadRequestException('ID đồ án không hợp lệ.');
    }
    if (kindRaw !== 'outline' && kindRaw !== 'report') {
      throw new BadRequestException(
        'Loại tệp không hợp lệ (chỉ nhận outline hoặc report).',
      );
    }
    const kind: ThesisFileKind = kindRaw;

    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException(
        kind === 'outline'
          ? 'Vui lòng chọn 1 tệp đề cương để nộp.'
          : 'Vui lòng chọn 1 tệp báo cáo để nộp.',
      );
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new BadRequestException('Tệp vượt quá giới hạn tối đa 10 MB.');
    }

    const fileName = decodeFilename(file.originalname || `${kind}.pdf`).trim();
    const ext = fileName.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? '';
    if (!ALLOWED_THESIS_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        'Chỉ nhận tệp .pdf, .docx, .pptx, .txt, .md, .zip hoặc .rar (tối đa 10 MB).',
      );
    }
    if (ext === '.pdf' && file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new BadRequestException('Tệp .pdf không đúng định dạng PDF.');
    }
    if (
      (ext === '.docx' || ext === '.pptx' || ext === '.zip') &&
      file.buffer.length >= 4 &&
      file.buffer.readUInt32LE(0) !== 0x04034b50
    ) {
      throw new BadRequestException(`Tệp ${ext} không đúng định dạng hợp lệ.`);
    }

    const thesis = await this.thesisModel.findById(thesisId).exec();
    if (!thesis) {
      throw new NotFoundException(`Không tìm thấy đồ án "${thesisId}".`);
    }

    await mkdir(THESIS_UPLOAD_DIR, { recursive: true });
    const storedName = `${thesisId}-${kind}${ext}`;
    const fullPath = path.join(THESIS_UPLOAD_DIR, storedName);
    await writeFile(fullPath, file.buffer);

    let extractedText = '';
    if (ext === '.pdf' || ext === '.docx' || ext === '.txt' || ext === '.md') {
      try {
        const extracted = await extractText(fileName, file.buffer);
        extractedText = extracted.text.slice(0, 25_000);
      } catch (err: any) {
        this.logger.warn(
          `Không trích xuất được văn bản từ tệp ${kind} "${fileName}": ${err?.message || err}`,
        );
      }
    }

    const uploadedAt = new Date();
    const attachment: ThesisFileAttachment = {
      fileName,
      mimeType: file.mimetype || 'application/octet-stream',
      sizeBytes: file.size,
      storagePath: storedName,
      extractedText,
      aiReview: null,
      uploadedAt,
    };

    if (kind === 'outline') {
      thesis.outlineFile = attachment;
    } else {
      thesis.reportFile = attachment;
    }

    const saved = await thesis.save();

    // Chạy AI đánh giá nền cho giảng viên xem — không làm sinh viên phải chờ và không hiện bên sinh viên.
    if (extractedText && this.gemini) {
      void this.runBackgroundFileReview(thesisId, kind, uploadedAt, {
        courseName: thesis.courseName,
        title: thesis.title,
        description: thesis.description,
        fileName,
        documentText: extractedText,
      });
    }

    return {
      success: true,
      kind,
      thesis: sanitizeThesis(saved),
    };
  }

  private async runBackgroundFileReview(
    thesisId: string,
    kind: 'outline' | 'report',
    uploadedAt: Date,
    input: {
      courseName?: string;
      title: string;
      description?: string;
      fileName: string;
      documentText: string;
    },
  ) {
    if (!this.gemini) return;
    try {
      const review = await this.gemini.evaluateThesisDocument({
        kind,
        ...input,
      });
      const field = kind === 'outline' ? 'outlineFile' : 'reportFile';
      await this.thesisModel
        .updateOne(
          { _id: thesisId, [`${field}.uploadedAt`]: uploadedAt },
          {
            $set: {
              [`${field}.aiReview`]: { ...review, evaluatedAt: new Date() },
            },
          },
        )
        .exec();
      this.logger.log(
        `AI đã hoàn tất đánh giá nền tệp ${kind} cho đồ án ${thesisId} (${review.score}/10).`,
      );
    } catch (err: any) {
      this.logger.warn(
        `AI đánh giá nền tệp ${kind} của đồ án ${thesisId} thất bại: ${err?.message || err}`,
      );
    }
  }

  async evaluateThesisFile(thesisId: string, kindRaw: string) {
    if (!isValidObjectId(thesisId)) {
      throw new BadRequestException('ID đồ án không hợp lệ.');
    }
    if (kindRaw !== 'outline' && kindRaw !== 'report') {
      throw new BadRequestException('Loại tệp không hợp lệ.');
    }
    if (!this.gemini) {
      throw new BadGatewayException('Dịch vụ AI Gemini chưa được cấu hình.');
    }

    const thesis = await this.thesisModel.findById(thesisId).exec();
    if (!thesis) {
      throw new NotFoundException('Không tìm thấy đồ án.');
    }
    const targetFile =
      kindRaw === 'outline' ? thesis.outlineFile : thesis.reportFile;
    if (!targetFile || !targetFile.storagePath) {
      throw new NotFoundException(
        kindRaw === 'outline'
          ? 'Sinh viên chưa nộp tệp đề cương để AI đánh giá.'
          : 'Sinh viên chưa nộp tệp báo cáo để AI đánh giá.',
      );
    }

    let text = targetFile.extractedText || '';
    if (!text) {
      const safeName = path.basename(targetFile.storagePath);
      const ext = safeName.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? '';
      if (ext !== '.pdf' && ext !== '.docx' && ext !== '.txt' && ext !== '.md') {
        throw new BadRequestException(
          'AI chỉ đọc được nội dung tệp .pdf, .docx, .txt hoặc .md.',
        );
      }
      const fullPath = path.resolve(THESIS_UPLOAD_DIR, safeName);
      if (!fullPath.startsWith(THESIS_UPLOAD_DIR)) {
        throw new BadRequestException('Đường dẫn tệp không hợp lệ.');
      }
      const buf = await readFile(fullPath);
      const extracted = await extractText(targetFile.fileName || safeName, buf);
      text = extracted.text.slice(0, 25_000);
      targetFile.extractedText = text;
    }

    const review = await this.gemini.evaluateThesisDocument({
      kind: kindRaw,
      courseName: thesis.courseName,
      title: thesis.title,
      description: thesis.description,
      fileName: targetFile.fileName,
      documentText: text,
    });

    targetFile.aiReview = { ...review, evaluatedAt: new Date() };
    thesis.markModified(kindRaw === 'outline' ? 'outlineFile' : 'reportFile');
    const saved = await thesis.save();
    return {
      success: true,
      kind: kindRaw,
      thesis: sanitizeThesis(saved),
    };
  }

  async downloadThesisFile(thesisId: string, kindRaw: string) {
    if (!isValidObjectId(thesisId)) {
      throw new BadRequestException('ID đồ án không hợp lệ.');
    }
    if (kindRaw !== 'outline' && kindRaw !== 'report') {
      throw new BadRequestException('Loại tệp không hợp lệ.');
    }
    const thesis = await this.thesisModel.findById(thesisId).lean().exec();
    if (!thesis) {
      throw new NotFoundException('Không tìm thấy đồ án.');
    }
    const file = kindRaw === 'outline' ? thesis.outlineFile : thesis.reportFile;
    if (!file?.storagePath) {
      throw new NotFoundException(
        kindRaw === 'outline'
          ? 'Sinh viên chưa nộp tệp đề cương.'
          : 'Sinh viên chưa nộp tệp báo cáo.',
      );
    }

    const safeName = path.basename(file.storagePath);
    const fullPath = path.resolve(THESIS_UPLOAD_DIR, safeName);
    if (!fullPath.startsWith(THESIS_UPLOAD_DIR)) {
      throw new BadRequestException('Đường dẫn tệp không hợp lệ.');
    }

    try {
      const buffer = await readFile(fullPath);
      return {
        fileName: file.fileName || safeName,
        mimeType: file.mimeType || 'application/octet-stream',
        buffer,
      };
    } catch {
      throw new NotFoundException('Không tìm thấy tệp trên máy chủ.');
    }
  }

  async deleteThesis(thesisId: string) {
    if (!isValidObjectId(thesisId)) {
      throw new BadRequestException('ID đồ án không hợp lệ.');
    }
    const deleted = await this.thesisModel.findByIdAndDelete(thesisId).lean().exec();
    if (!deleted) {
      throw new NotFoundException('Không tìm thấy đồ án.');
    }
    return { success: true, deletedId: thesisId };
  }

  async updateMilestone(
    thesisId: string,
    milestoneId: string,
    status: string,
    aiFeedback?: string,
    teacherFeedback?: string,
  ) {
    if (
      !isValidObjectId(thesisId) ||
      !isValidObjectId(milestoneId) ||
      !['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(status)
    ) {
      throw new BadRequestException('ID hoặc trạng thái mốc không hợp lệ');
    }
    const thesis = await this.thesisModel.findById(thesisId).exec();
    if (!thesis) {
      throw new NotFoundException(`Thesis "${thesisId}" not found`);
    }

    const milestone = thesis.milestones.find(
      (m: any) => m._id.toString() === milestoneId || m.id === milestoneId,
    );

    if (!milestone) {
      throw new NotFoundException(
        `Milestone "${milestoneId}" not found in thesis`,
      );
    }

    const statusChanged = milestone.status !== status;
    milestone.status = status as any;
    if (aiFeedback !== undefined) {
      milestone.aiFeedback = aiFeedback;
    }
    if (teacherFeedback !== undefined) {
      milestone.teacherFeedback =
        typeof teacherFeedback === 'string'
          ? teacherFeedback.trim().slice(0, 5000)
          : '';
    }

    const totalMilestones = thesis.milestones.length;
    const completedCount = thesis.milestones.filter(
      (m: any) => m.status === 'COMPLETED',
    ).length;

    const progressPercent =
      totalMilestones > 0
        ? Math.round((completedCount / totalMilestones) * 100)
        : 0;

    thesis.progressPercent = progressPercent;
    thesis.defenseStatus = progressPercent >= 75 ? 'ELIGIBLE' : 'NOT_ELIGIBLE';

    await thesis.save();

    // Gửi webhook thông báo tiến độ (email) sang n8n khi trạng thái mốc thay đổi; không chặn lưu nhận xét của giảng viên.
    if (statusChanged && aiFeedback === undefined) {
      const url = this.config.get<string>('N8N_THESIS_URL');
      if (url) {
        void this.webhook
          .sendToN8n(
            {
              thesisId,
              milestoneId,
              status,
              teacherFeedback: milestone.teacherFeedback || '',
            },
            'THESIS_MILESTONE_UPDATED',
            url,
            0,
            60000,
          )
          .catch((err: any) => {
            this.logger.warn(
              `Gửi webhook thông báo mốc đồ án ${thesisId} thất bại: ${err?.message || err}`,
            );
          });
      }
    }
    return { success: true, thesis: sanitizeThesis(thesis) };
  }

  async saveFeedback(
    thesisId: string,
    milestoneId: string,
    aiFeedback: unknown,
  ) {
    if (
      !isValidObjectId(thesisId) ||
      !isValidObjectId(milestoneId) ||
      typeof aiFeedback !== 'string' ||
      !aiFeedback.trim() ||
      aiFeedback.length > 30000
    ) {
      throw new BadRequestException('ID hoặc phản hồi không hợp lệ');
    }
    // Only write feedback while this exact milestone is still completed; callbacks must not emit another webhook.
    const thesis = await this.thesisModel
      .findOneAndUpdate(
        {
          _id: thesisId,
          milestones: { $elemMatch: { _id: milestoneId, status: 'COMPLETED' } },
        },
        { $set: { 'milestones.$.aiFeedback': aiFeedback.trim() } },
        { new: true },
      )
      .exec();
    if (!thesis) {
      const current = await this.thesisModel.findById(thesisId).exec();
      if (
        !current ||
        !current.milestones.some((m: any) => String(m._id) === milestoneId)
      )
        throw new NotFoundException('Không tìm thấy đồ án hoặc mốc');
      throw new ConflictException('Mốc không còn ở trạng thái COMPLETED');
    }
    return { success: true, thesisId, milestoneId };
  }
}
