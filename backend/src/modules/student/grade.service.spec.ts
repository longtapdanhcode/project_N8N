import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { GradeService, scoreToGradeMeta } from './grade.service';

describe('scoreToGradeMeta', () => {
  it('converts 10-point scores to 4.0 scale and letter grades', () => {
    expect(scoreToGradeMeta(9.0)).toEqual({ gpa4: 4.0, letterGrade: 'A', passed: true });
    expect(scoreToGradeMeta(8.2)).toEqual({ gpa4: 3.5, letterGrade: 'B+', passed: true });
    expect(scoreToGradeMeta(7.0)).toEqual({ gpa4: 3.0, letterGrade: 'B', passed: true });
    expect(scoreToGradeMeta(4.0)).toEqual({ gpa4: 1.0, letterGrade: 'D', passed: true });
    expect(scoreToGradeMeta(3.9)).toEqual({ gpa4: 0.0, letterGrade: 'F', passed: false });
  });
});

describe('GradeService', () => {
  const validId = new Types.ObjectId().toString();

  function makeService(overrides: {
    student?: any;
    existingGrade?: any;
    allGrades?: any[];
  } = {}) {
    const updatedStudents: any[] = [];
    const createdGrades: any[] = [];

    const gradeModel: any = {
      find: () => ({
        lean: () => ({ exec: async () => overrides.allGrades ?? [] }),
      }),
      findOne: () => ({
        exec: async () => overrides.existingGrade ?? null,
      }),
      findById: () => ({
        exec: async () => overrides.existingGrade ?? null,
      }),
      findByIdAndDelete: () => ({
        lean: () => ({ exec: async () => overrides.existingGrade ?? null }),
      }),
      create: async (doc: any) => {
        createdGrades.push(doc);
        return { toObject: () => ({ _id: validId, ...doc }) };
      },
    };

    const studentModel: any = {
      findById: () => ({
        lean: () => ({ exec: async () => overrides.student ?? null }),
      }),
      updateOne: (filter: any, update: any) => {
        updatedStudents.push({ filter, update });
        return { exec: async () => ({ modifiedCount: 1 }) };
      },
    };

    return {
      service: new GradeService(gradeModel, studentModel),
      updatedStudents,
      createdGrades,
    };
  }

  it('rejects out-of-range scores and invalid credits', async () => {
    const { service } = makeService({ student: { _id: '23IT003', full_name: 'An' } });
    await expect(
      service.upsertGrade({ studentId: '23IT003', subject: 'Web', score: 11, credits: 3 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.upsertGrade({ studentId: '23IT003', subject: 'Web', score: 8, credits: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws NotFoundException if student does not exist', async () => {
    const { service } = makeService({ student: null });
    await expect(
      service.upsertGrade({ studentId: 'NO_SUCH_ID', subject: 'Web', score: 8, credits: 3 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates a grade and recalculates credit-weighted GPA on 4.0 scale', async () => {
    const { service, updatedStudents } = makeService({
      student: { _id: '23IT003', full_name: 'Hoàng Lê An', class_name: '23IT1', major: 'CNTT' },
      allGrades: [
        { student_id: '23IT003', subject: 'Web', score: 9.0, credits: 3 }, // 4.0 * 3 = 12
        { student_id: '23IT003', subject: 'AI', score: 7.5, credits: 3 },  // 3.0 * 3 = 9
      ],
    });

    const result = await service.upsertGrade({
      studentId: '23IT003',
      subject: 'Web',
      score: 9.0,
      credits: 3,
    });

    expect(result.success).toBe(true);
    expect(result.action).toBe('created');
    expect(result.grade.letterGrade).toBe('A');
    expect(result.grade.studentGpa).toBe(3.5);
    expect(updatedStudents[0]).toEqual({
      filter: { _id: '23IT003' },
      update: { $set: { gpa: 3.5 } },
    });
  });

  it('rejects invalid ObjectId on update and delete', async () => {
    const { service } = makeService();
    await expect(service.updateGrade('not-an-id', { score: 8 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.deleteGrade('not-an-id')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
