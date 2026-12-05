import {
  Body,
  Controller,
  Delete,
  Get,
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
import { ThesisService, ThesisFilterDto } from './thesis.service';

@Controller('theses')
export class ThesisController {
  constructor(private readonly thesisService: ThesisService) {}

  @Get()
  async getTheses(@Query() query: ThesisFilterDto) {
    return await this.thesisService.findAll(query);
  }

  /** Giảng viên tạo đồ án cho sinh viên và đặt tên học phần / môn đồ án. */
  @Post()
  async createThesis(@Body() body: unknown) {
    return await this.thesisService.createThesis(body);
  }

  /** Giảng viên hoặc sinh viên cập nhật tên đề tài / mô tả / tên học phần. */
  @Patch(':id')
  async updateThesis(@Param('id') id: string, @Body() body: unknown) {
    return await this.thesisService.updateThesisDetails(id, body);
  }

  @Delete(':id')
  async deleteThesis(@Param('id') id: string) {
    return await this.thesisService.deleteThesis(id);
  }

  /** Sinh viên nộp tệp đề cương (outline) hoặc tệp báo cáo (report), tối đa 10 MB. */
  @Post(':id/files/:kind')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }),
  )
  async uploadFile(
    @Param('id') thesisId: string,
    @Param('kind') kind: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return await this.thesisService.uploadThesisFile(thesisId, kind, file);
  }

  /** Tải tệp đề cương hoặc tệp báo cáo của đồ án. */
  @Get(':id/files/:kind')
  async downloadFile(
    @Param('id') thesisId: string,
    @Param('kind') kind: string,
    @Res() res: Response,
  ) {
    const file = await this.thesisService.downloadThesisFile(thesisId, kind);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    );
    res.send(file.buffer);
  }

  /** Giảng viên yêu cầu AI đọc nội dung tệp đề cương/báo cáo và đánh giá chi tiết. */
  @Post(':id/files/:kind/evaluate')
  async evaluateFile(
    @Param('id') thesisId: string,
    @Param('kind') kind: string,
  ) {
    return await this.thesisService.evaluateThesisFile(thesisId, kind);
  }

  @Patch(':id/milestones/:milestoneId')
  async updateMilestone(
    @Param('id') thesisId: string,
    @Param('milestoneId') milestoneId: string,
    @Body()
    body: { status: string; aiFeedback?: string; teacherFeedback?: string },
  ) {
    return await this.thesisService.updateMilestone(
      thesisId,
      milestoneId,
      body.status,
      body.aiFeedback,
      body.teacherFeedback,
    );
  }
}

@Controller('internal/theses')
// n8n gọi bằng khóa riêng (x-internal-api-key), không đi qua cổng 3000.
@SkipPortalKey()
@UseGuards(InternalApiGuard)
export class ThesisFeedbackController {
  constructor(private readonly service: ThesisService) {}

  @Post(':id/milestones/:milestoneId/feedback')
  save(
    @Param('id') id: string,
    @Param('milestoneId') milestoneId: string,
    @Body() body: any,
  ) {
    return this.service.saveFeedback(id, milestoneId, body?.aiFeedback);
  }
}
