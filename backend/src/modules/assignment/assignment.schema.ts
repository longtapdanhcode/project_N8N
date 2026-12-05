import { Schema } from 'mongoose';

export interface Assignment {
  _id: string;
  title: string;
  description: string;
  courseName?: string;
  classId?: string;
  criteria: string[];
  dueDate: Date;
  allowLate: boolean;
  createdBy?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export const AssignmentSchema = new Schema<Assignment>(
  {
    _id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    courseName: { type: String, default: '' },
    classId: { type: String, default: '', index: true },
    criteria: { type: [String], default: [] },
    dueDate: { type: Date, required: true, index: true },
    allowLate: { type: Boolean, default: false },
    createdBy: { type: String, default: 'Giảng viên' },
  },
  { timestamps: true, collection: 'assignments' },
);
