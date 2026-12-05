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
import { AssignmentService } from './assignment.service';

@Controller('assignments')
export class AssignmentController {
  constructor(private readonly assignmentService: AssignmentService) {}

  @Get()
  list(
    @Query('classId') classId?: string,
    @Query('studentId') studentId?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.assignmentService.list({ classId, studentId, search, status });
  }

  @Post()
  create(@Body() body: unknown) {
    return this.assignmentService.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: unknown) {
    return this.assignmentService.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.assignmentService.remove(id);
  }
}
