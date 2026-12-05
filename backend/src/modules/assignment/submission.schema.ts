import { Schema } from 'mongoose';

export interface SubmissionAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath?: string;
}

export interface Submission {
  _id: string;
  studentId: string;
  assignmentId?: string;
  courseName?: string;
  assignmentTitle: string;
  content: string;
  criteria: string[];
  dueDate?: Date;
  submittedLate?: boolean;
  attachment?: SubmissionAttachment;
  status: string;
  readTokenHash: string;
  feedback?: {
    summary: string;
    score: number;
    strengths: string[];
    weaknesses: string[];
    suggestions: string[];
  };
  teacherReview?: {
    score: number;
    comment?: string;
    reviewerName?: string;
    reviewedAt: Date;
  };
  model?: string;
  notification?: { status: string; score: number; summary: string };
}

export const SubmissionSchema = new Schema<Submission>(
  {
    _id: { type: String, required: true },
    studentId: { type: String, required: true, index: true },
    assignmentId: { type: String, default: '', index: true },
    courseName: { type: String, default: '' },
    assignmentTitle: { type: String, required: true },
    content: { type: String, required: true },
    criteria: { type: [String], default: [] },
    dueDate: { type: Date },
    submittedLate: { type: Boolean, default: false },
    attachment: {
      fileName: String,
      mimeType: String,
      sizeBytes: Number,
      storagePath: String,
    },
    status: {
      type: String,
      enum: ['QUEUED', 'COMPLETED', 'QUEUE_FAILED', 'FAILED'],
      default: 'QUEUED',
    },
    readTokenHash: { type: String, required: true, select: false },
    feedback: {
      summary: String,
      score: Number,
      strengths: [String],
      weaknesses: [String],
      suggestions: [String],
    },
    teacherReview: {
      score: Number,
      comment: String,
      reviewerName: String,
      reviewedAt: Date,
    },
    model: String,
    notification: { status: String, score: Number, summary: String },
  },
  { timestamps: true, collection: 'submissions' },
);
