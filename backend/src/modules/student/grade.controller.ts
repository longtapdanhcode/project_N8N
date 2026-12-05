import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { GradeService } from './grade.service';
import type { GradeListQuery } from './grade.service';

@Controller('grades')
export class GradeController {
  constructor(private readonly gradeService: GradeService) {}

  @Get()
  list(@Query() query: GradeListQuery) {
    return this.gradeService.list(query);
  }

  @Get('subjects')
  subjects() {
    return this.gradeService.getSubjects();
  }

  @Post()
  upsert(@Body() body: unknown) {
    return this.gradeService.upsertGrade(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.gradeService.updateGrade(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.gradeService.deleteGrade(id);
  }
}
