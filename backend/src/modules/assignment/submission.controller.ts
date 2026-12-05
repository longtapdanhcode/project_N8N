import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { InternalApiGuard } from '../webhook/internal-api.guard';
import { SkipPortalKey } from '../auth/portal-key.guard';
import { MAX_UPLOAD_BYTES } from '../document/file-text';
import { SubmissionService } from './submission.service';
import { PushService } from '../push/push.service';
import { SubmissionListService } from './submission-list.service';
import type { SubmissionListQuery } from './submission-list.service';

@Controller('submissions')
export class SubmissionController {
  constructor(
    private readonly service: SubmissionService,
    private readonly listService: SubmissionListService,
  ) {}

  /** Danh sách cho giảng viên; cổng frontend chỉ mở route này cho phiên giảng viên. */
  @Get()
  list(@Query() query: SubmissionListQuery) {
    return this.listService.list(query);
  }

  /** Danh sách bài đã nộp của một sinh viên (BFF sinh viên tự khóa studentId theo phiên). */
  @Get('mine')
  mine(@Query('studentId') studentId: string) {
    return this.service.listForStudent(studentId);
  }

  @Post()
  submit(@Body() body: unknown) {
    return this.service.submit(body);
  }

  /** Nộp 1 tệp bài tập (tối đa 10 MB), trích văn bản gửi AI đánh giá và lưu tệp gốc cho giảng viên. */
  @Post('file')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }),
  )
  submitFile(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: unknown,
  ) {
    return this.service.submitFile(file, body);
  }

  /** Tải tệp đính kèm bài nộp cho giảng viên xem lại. */
  @Get(':id/file')
  async downloadFile(@Param('id') id: string, @Res() res: Response) {
    const file = await this.service.getAttachmentFile(id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    );
    res.send(file.buffer);
  }

  @Get(':id')
  result(
    @Param('id') id: string,
    @Headers('x-submission-token') token: string,
  ) {
    return this.service.result(id, token);
  }

  /** Giảng viên chốt/sửa điểm bài nộp; cổng frontend chỉ mở route này cho phiên giảng viên. */
  @Patch(':id/review')
  review(@Param('id') id: string, @Body() body: unknown) {
    return this.service.reviewSubmission(id, body);
  }
}

@Controller('api/internal')
// n8n gọi bằng khóa riêng (x-internal-api-key), không đi qua cổng 3000.
@SkipPortalKey()
@UseGuards(InternalApiGuard)
export class SubmissionCallbackController {
  constructor(
    private readonly service: SubmissionService,
    private readonly push: PushService,
  ) {}

  @Get('submissions/:id')
  find(@Param('id') id: string) {
    return this.service.find(id);
  }

  @Post('submissions/:id/ai-feedback')
  save(@Param('id') id: string, @Body() body: unknown) {
    return this.service.saveFeedback(id, body);
  }

  @Post('notifications/assignment-analyzed')
  async notify(@Body() body: unknown) {
    const result = await this.service.recordNotification(body);
    if (result.firstTime) {
      const score = Number.isInteger(result.score)
        ? String(result.score)
        : result.score.toFixed(1);
      // Không await: gửi thông báo đẩy chậm hay lỗi không được làm n8n chờ hoặc thử lại.
      void this.push.notifyStudent(result.studentId, {
        title: 'Đã có nhận xét bài nộp',
        body: `${result.assignmentTitle.slice(0, 120)} · ${score}/10`,
        url: '/student/index.html#assignments',
        tag: `submission-${result.response.submissionId}`,
      });
    }
    return result.response;
  }
}
