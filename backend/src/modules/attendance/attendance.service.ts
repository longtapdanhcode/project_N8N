import { escapeRegex } from '../../common/escape-regex';
import { readSearchFilter } from '../../common/search-filter';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { WebhookService } from '../webhook/webhook.service';
import { SupabaseService } from '../ai/supabase.service';
import { Student } from '../student/schemas/student.schema';
import { AttendanceRecord as AttendanceDoc } from '../academic-warning/schemas/student-warning.schema';
import { OfflineAttendanceSyncDto } from './dto/offline-attendance-sync.dto';

const ALLOWED_SESSION_STATUSES = ['PRESENT', 'ABSENT', 'EXCUSED'] as const;
type SessionStatus = (typeof ALLOWED_SESSION_STATUSES)[number];

function computeAttendanceStatus(
  absenceRate: number,
): 'NORMAL' | 'WARNING' | 'PROHIBITED' {
  if (absenceRate > 0.2) return 'PROHIBITED';
  if (absenceRate >= 0.15) return 'WARNING';
  return 'NORMAL';
}

function sortSessionNames(names: string[]): string[] {
  const numOf = (s: string) => {
    const m = s.match(/Buổi\s*(\d+)/i);
    return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
  };
  return [...names].sort((a, b) => {
    const na = numOf(a);
    const nb = numOf(b);
    if (na !== nb) return na - nb;
    return a.localeCompare(b, 'vi');
  });
}

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    private readonly webhookService: WebhookService,
    private readonly configService: ConfigService,
    private readonly supabaseService: SupabaseService,
    @InjectModel(Student.name)
    private readonly studentModel: Model<Student>,
    @Optional()
    @InjectModel(AttendanceDoc.name)
    private readonly attendanceModel?: Model<AttendanceDoc>,
  ) {}

  /**
   * Receives offline attendance batch from PWA client, attaches synced_at timestamp,
   * forwards to n8n webhook workflow with HMAC signature, and returns ack/summary response.
   */
  async syncOfflineAttendance(
    dto: OfflineAttendanceSyncDto,
    idempotencyKey?: string,
  ) {
    const syncedAt = new Date().toISOString();
    const payload = {
      device_id: dto.device_id,
      records: dto.records || [],
      synced_at: syncedAt,
    };

    this.logger.log(
      `Received offline attendance batch from device "${dto.device_id}" (${payload.records.length} records). Forwarding to n8n...`,
    );

    const n8nAttendanceUrl = this.configService.get<string>(
      'N8N_ATTENDANCE_SYNC_URL',
      'http://localhost:5678/webhook/attendance-offline-sync',
    );

    // PWA gửi lại cùng Idempotency-Key cho một lô; chuyển cho n8n làm X-Delivery-Id để bỏ trùng.
    const deliveryResult = await this.webhookService.sendToN8n(
      payload,
      'OFFLINE_ATTENDANCE_SYNC',
      n8nAttendanceUrl,
      undefined,
      undefined,
      { deliveryId: idempotencyKey },
    );

    if (deliveryResult.success && deliveryResult.data) {
      return deliveryResult.data;
    }

    // Graceful fallback response when n8n upstream is mocked/offline
    return {
      success: deliveryResult.success,
      statusCode: deliveryResult.statusCode,
      ack_token: `ack-${Date.now()}`,
      accepted_count: payload.records.length,
      discarded_conflicts: 0,
      synced_at: syncedAt,
      device_id: dto.device_id,
    };
  }

  /**
   * Endpoint: GET /attendance/history
   * Queries attendance records from Supabase public.attendance
   */
  async getAttendanceHistory(query: {
    class_section_id?: string;
    student_id?: string;
    page?: number;
    limit?: number;
  }) {
    const client = this.supabaseService.getClient();
    let q = client.from('attendance').select('*');

    if (query.class_section_id) {
      q = q.eq('class_section_id', query.class_section_id);
    }
    if (query.student_id) {
      q = q.eq('student_id', query.student_id);
    }

    const limit = Math.max(1, Number(query.limit || 50));
    const page = Math.max(1, Number(query.page || 1));
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } = await q
      .order('device_timestamp', { ascending: false })
      .range(from, to);

    if (error) {
      this.logger.error(`Error querying attendance history: ${error.message}`);
      throw new Error(error.message);
    }

    return {
      data: data || [],
      page,
      limit,
      total: count ?? (data?.length || 0),
    };
  }

  private async getExcusedCountsMap(studentIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!this.attendanceModel || studentIds.length === 0) return map;
    const rows = await this.attendanceModel
      .aggregate([
        { $match: { student_id: { $in: studentIds }, status: 'EXCUSED' } },
        { $group: { _id: '$student_id', count: { $sum: 1 } } },
      ])
      .exec();
    for (const r of rows) {
      map.set(String(r._id), Number(r.count) || 0);
    }
    return map;
  }

  private mapStudentAttendanceRow(s: any, excusedAbsences = 0) {
    const totalSessions = Math.max(0, Number(s.total_sessions ?? 20));
    const absentSessions = Math.max(0, Number(s.absent_sessions ?? 0));
    const attendedSessions = Math.max(
      0,
      totalSessions - absentSessions - excusedAbsences,
    );
    const absenceRate =
      totalSessions > 0
        ? Number((absentSessions / totalSessions).toFixed(4))
        : 0;
    const status = computeAttendanceStatus(absenceRate);

    return {
      id: `att-${s._id}`,
      studentId: String(s._id),
      studentName: s.full_name || 'Chưa có họ tên',
      classId: s.class_name || '',
      subjectCode: s.class_name || 'CHUNG',
      subjectName: s.major || 'Chuyên cần theo lớp',
      totalSessions,
      attendedSessions,
      absentSessions,
      excusedAbsences,
      absenceRate,
      status,
      lastUpdated:
        s.updatedAt instanceof Date
          ? s.updatedAt.toISOString()
          : new Date().toISOString(),
    };
  }

  /**
   * Endpoint: GET /attendance/records
   * Fetches real per-student attendance counts with class filtering, sorting & class summary
   */
  async getAttendanceRecords(options: {
    search?: string;
    status?: string;
    classId?: string;
    page?: number | string;
    pageSize?: number | string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  } = {}) {
    const page = Math.max(1, Number(options.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(options.pageSize || 20)));
    const baseQuery: Record<string, any> = {};

    const q = readSearchFilter(options.search);
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      baseQuery.$or = [{ _id: regex }, { full_name: regex }, { class_name: regex }];
    }

    if (options.classId && options.classId.trim()) {
      baseQuery.class_name = options.classId.trim();
    }

    const query: Record<string, any> = { ...baseQuery };
    if (options.status && options.status !== 'ALL') {
      if (options.status === 'PROHIBITED') {
        query.exam_prohibited = true;
      } else if (options.status === 'WARNING') {
        query.attendance_warning = true;
        query.exam_prohibited = { $ne: true };
      } else if (options.status === 'NORMAL') {
        query.attendance_warning = { $ne: true };
        query.exam_prohibited = { $ne: true };
      }
    }

    const sortFieldMap: Record<string, string> = {
      studentName: 'full_name',
      studentId: '_id',
      classId: 'class_name',
      absentSessions: 'absent_sessions',
      absenceRate: 'attendance_rate',
      status: 'absent_sessions',
    };
    const sortKey = options.sortBy && sortFieldMap[options.sortBy]
      ? sortFieldMap[options.sortBy]
      : '_id';
    let dir: 1 | -1 = options.sortOrder === 'desc' ? -1 : 1;
    // attendance_rate giảm dần nghĩa là tỷ lệ vắng tăng dần -> đảo chiều khi sort theo absenceRate
    if (options.sortBy === 'absenceRate') {
      dir = dir === 1 ? -1 : 1;
    }

    const [total, students, summaryRows] = await Promise.all([
      this.studentModel.countDocuments(query),
      this.studentModel
        .find(query)
        .sort({ [sortKey]: dir, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean()
        .exec(),
      this.studentModel
        .aggregate([
          { $match: baseQuery },
          {
            $group: {
              _id: null,
              totalStudents: { $sum: 1 },
              totalAbsences: { $sum: { $ifNull: ['$absent_sessions', 0] } },
              prohibitedCount: {
                $sum: { $cond: [{ $eq: ['$exam_prohibited', true] }, 1, 0] },
              },
              warningCount: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ['$attendance_warning', true] },
                        { $ne: ['$exam_prohibited', true] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
        .exec()
        .catch(() => []),
    ]);

    const excusedMap = await this.getExcusedCountsMap(
      students.map((s) => String(s._id)),
    );
    const data = students.map((s) =>
      this.mapStudentAttendanceRow(s, excusedMap.get(String(s._id)) ?? 0),
    );

    const agg = summaryRows?.[0];
    const totalStudents = agg?.totalStudents ?? total;
    const prohibitedCount = agg?.prohibitedCount ?? 0;
    const warningCount = agg?.warningCount ?? 0;
    const summary = {
      totalStudents,
      normalCount: Math.max(0, totalStudents - prohibitedCount - warningCount),
      warningCount,
      prohibitedCount,
      totalAbsences: agg?.totalAbsences ?? 0,
    };

    return {
      data,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      summary,
    };
  }

  /**
   * Endpoint: GET /attendance/class-roster?classId=...&session=...
   * Returns all students in a class with their current absence counts and optional existing session statuses.
   */
  async getClassRoster(classIdRaw: string, sessionRaw?: string) {
    const classId = typeof classIdRaw === 'string' ? classIdRaw.trim() : '';
    if (!classId) {
      throw new BadRequestException('Vui lòng chọn lớp để tải danh sách điểm danh.');
    }

    const students = await this.studentModel
      .find({ class_name: classId })
      .sort({ _id: 1 })
      .lean()
      .exec();

    const studentIds = students.map((s) => String(s._id));
    const [excusedMap, existingSessionsRaw, sessionEntries] = await Promise.all([
      this.getExcusedCountsMap(studentIds),
      this.attendanceModel && studentIds.length
        ? this.attendanceModel
            .distinct('session', { student_id: { $in: studentIds } })
            .exec()
        : Promise.resolve([]),
      this.attendanceModel && studentIds.length && sessionRaw?.trim()
        ? this.attendanceModel
            .find({
              student_id: { $in: studentIds },
              session: sessionRaw.trim(),
            })
            .lean()
            .exec()
        : Promise.resolve([]),
    ]);

    const sessions = sortSessionNames(
      (existingSessionsRaw as unknown[]).filter(
        (x): x is string => typeof x === 'string' && !!x.trim(),
      ),
    );

    // Gợi ý tên buổi tiếp theo (VD: Buổi 21)
    let maxNum = 0;
    for (const s of sessions) {
      const m = s.match(/Buổi\s*(\d+)/i);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    const suggestedSession = `Buổi ${maxNum + 1}`;

    const entryMap = new Map(
      sessionEntries.map((e: any) => [String(e.student_id), e]),
    );

    let warningCount = 0;
    let prohibitedCount = 0;
    let totalAbsences = 0;

    const roster = students.map((s) => {
      const row = this.mapStudentAttendanceRow(
        s,
        excusedMap.get(String(s._id)) ?? 0,
      );
      totalAbsences += row.absentSessions;
      if (row.status === 'PROHIBITED') prohibitedCount++;
      else if (row.status === 'WARNING') warningCount++;

      const existing = entryMap.get(row.studentId);
      const currentStatus =
        existing &&
        (ALLOWED_SESSION_STATUSES as readonly string[]).includes(existing.status)
          ? (existing.status as SessionStatus)
          : undefined;

      return {
        studentId: row.studentId,
        fullName: row.studentName,
        classId: row.classId,
        totalSessions: row.totalSessions,
        attendedSessions: row.attendedSessions,
        absentSessions: row.absentSessions,
        excusedAbsences: row.excusedAbsences,
        absenceRate: row.absenceRate,
        status: row.status,
        currentSessionStatus: currentStatus,
        currentSessionNote:
          typeof existing?.note === 'string' ? existing.note : '',
      };
    });

    return {
      classId,
      sessions,
      suggestedSession,
      summary: {
        totalStudents: roster.length,
        normalCount: Math.max(0, roster.length - warningCount - prohibitedCount),
        warningCount,
        prohibitedCount,
        totalAbsences,
      },
      students: roster,
    };
  }

  /**
   * Endpoint: POST /attendance/class-session
   * Records or updates attendance for an entire class session and recalculates student absence stats.
   */
  async recordClassSession(body: any) {
    if (!this.attendanceModel) {
      throw new BadRequestException('Dịch vụ lưu điểm danh chưa được cấu hình.');
    }

    const classId =
      typeof body?.classId === 'string' ? body.classId.trim() : '';
    const session =
      typeof body?.session === 'string' ? body.session.trim() : '';
    const date =
      typeof body?.date === 'string' && body.date.trim()
        ? body.date.trim().slice(0, 30)
        : new Date().toISOString().slice(0, 10);
    const entries = body?.entries;

    if (!classId || classId.length > 100) {
      throw new BadRequestException('classId không hợp lệ.');
    }
    if (!session || session.length > 120) {
      throw new BadRequestException(
        'Tên buổi học không được rỗng và tối đa 120 ký tự.',
      );
    }
    if (!Array.isArray(entries) || entries.length === 0 || entries.length > 200) {
      throw new BadRequestException(
        'Danh sách điểm danh phải có từ 1 đến 200 sinh viên.',
      );
    }

    const normalized: Array<{
      studentId: string;
      status: SessionStatus;
      note: string;
    }> = [];
    for (const item of entries) {
      const studentId =
        typeof item?.studentId === 'string' ? item.studentId.trim() : '';
      const status =
        typeof item?.status === 'string' ? item.status.trim().toUpperCase() : '';
      if (!studentId || studentId.length > 100) {
        throw new BadRequestException('Có mã sinh viên không hợp lệ.');
      }
      if (!(ALLOWED_SESSION_STATUSES as readonly string[]).includes(status)) {
        throw new BadRequestException(
          `Trạng thái điểm danh "${status}" không hợp lệ (chỉ nhận PRESENT, ABSENT, EXCUSED).`,
        );
      }
      const note =
        typeof item?.note === 'string' ? item.note.trim().slice(0, 300) : '';
      normalized.push({
        studentId,
        status: status as SessionStatus,
        note,
      });
    }

    const studentIds = [...new Set(normalized.map((e) => e.studentId))];
    const validStudents = await this.studentModel
      .find({ _id: { $in: studentIds }, class_name: classId }, { _id: 1 })
      .lean()
      .exec();
    const validSet = new Set(validStudents.map((s) => String(s._id)));
    const invalidIds = studentIds.filter((id) => !validSet.has(id));
    if (invalidIds.length > 0) {
      throw new BadRequestException(
        `Sinh viên không thuộc lớp ${classId}: ${invalidIds.slice(0, 5).join(', ')}`,
      );
    }

    // Upsert từng sinh viên theo (student_id, session) để điểm danh lại cùng buổi sẽ cập nhật gọn.
    const bulkOps = normalized.map((entry) => ({
      updateOne: {
        filter: { student_id: entry.studentId, session },
        update: {
          $set: {
            student_id: entry.studentId,
            session,
            status: entry.status,
            class_name: classId,
            date,
            note: entry.note,
          },
        },
        upsert: true,
      },
    }));
    await this.attendanceModel.bulkWrite(bulkOps);

    // Tính lại tổng số buổi, số buổi vắng không phép, tỷ lệ chuyên cần và cờ cảnh báo/cấm thi.
    const statsRows = await this.attendanceModel
      .aggregate([
        { $match: { student_id: { $in: studentIds } } },
        {
          $group: {
            _id: '$student_id',
            totalSessions: { $sum: 1 },
            absentSessions: {
              $sum: { $cond: [{ $eq: ['$status', 'ABSENT'] }, 1, 0] },
            },
          },
        },
      ])
      .exec();

    const studentUpdates = statsRows.map((row: any) => {
      const totalSessions = Math.max(1, Number(row.totalSessions) || 1);
      const absentSessions = Math.max(0, Number(row.absentSessions) || 0);
      const absenceRate = absentSessions / totalSessions;
      const attendanceRate = Math.round(
        ((totalSessions - absentSessions) / totalSessions) * 100,
      );
      const examProhibited = absenceRate > 0.2;
      const attendanceWarning = absenceRate >= 0.15;
      return {
        updateOne: {
          filter: { _id: String(row._id) },
          update: {
            $set: {
              total_sessions: totalSessions,
              absent_sessions: absentSessions,
              attendance_rate: attendanceRate,
              attendance_warning: attendanceWarning,
              exam_prohibited: examProhibited,
            },
          },
        },
      };
    });

    if (studentUpdates.length > 0) {
      await this.studentModel.bulkWrite(studentUpdates);
    }

    const presentCount = normalized.filter((e) => e.status === 'PRESENT').length;
    const absentCount = normalized.filter((e) => e.status === 'ABSENT').length;
    const excusedCount = normalized.filter((e) => e.status === 'EXCUSED').length;

    return {
      success: true,
      classId,
      session,
      date,
      savedCount: normalized.length,
      presentCount,
      absentCount,
      excusedCount,
    };
  }

  /**
   * Endpoint: GET /attendance/student/:studentId
   * Returns a student's real absence summary and session-by-session attendance history.
   */
  async getStudentAttendance(studentIdRaw: string) {
    const studentId =
      typeof studentIdRaw === 'string' ? studentIdRaw.trim() : '';
    const student = await this.studentModel.findById(studentId).lean().exec();
    if (!student) {
      throw new NotFoundException(`Không tìm thấy sinh viên "${studentId}".`);
    }

    const rawSessions = this.attendanceModel
      ? await this.attendanceModel
          .find({ student_id: studentId })
          .lean()
          .exec()
      : [];

    const excusedCount = rawSessions.filter(
      (r: any) => r.status === 'EXCUSED',
    ).length;
    const summary = this.mapStudentAttendanceRow(student, excusedCount);

    const sessions = rawSessions
      .map((r: any) => {
        const ts = r.updatedAt || r.createdAt || r.created_at;
        return {
          _id: String(r._id),
          session: String(r.session || ''),
          status: String(r.status || 'PRESENT') as SessionStatus,
          classId: String(r.class_name || student.class_name || ''),
          date: typeof r.date === 'string' ? r.date : '',
          note: typeof r.note === 'string' ? r.note : '',
          updatedAt:
            ts instanceof Date ? ts.toISOString() : typeof ts === 'string' ? ts : '',
        };
      })
      .sort((a, b) => {
        const na = a.session.match(/Buổi\s*(\d+)/i);
        const nb = b.session.match(/Buổi\s*(\d+)/i);
        if (na && nb) return Number(nb[1]) - Number(na[1]);
        return b.updatedAt.localeCompare(a.updatedAt);
      });

    return {
      student: {
        studentId: summary.studentId,
        fullName: summary.studentName,
        classId: summary.classId,
        email: student.student_email || '',
        major: student.major || '',
      },
      summary: {
        totalSessions: summary.totalSessions,
        attendedSessions: summary.attendedSessions,
        absentSessions: summary.absentSessions,
        excusedAbsences: summary.excusedAbsences,
        absenceRate: summary.absenceRate,
        status: summary.status,
      },
      sessions,
    };
  }
}
