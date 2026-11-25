import { ArrayMaxSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
export class ApplyDto {
  @IsString() @Length(20, 3000) rpExperience: string;
  @IsString() @Length(50, 4000) characterConcept: string;
  @IsString() @Length(20, 2000) motivation: string;
  @IsOptional() @IsString() @Length(2, 60) discordTag?: string;
}
export class SubmitExamDto { @IsString() attemptId: string; @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) @Min(0, { each: true }) @Max(9, { each: true }) answers: number[]; }
export class DecideDto { @IsIn(['INTERVIEW', 'REJECT']) decision: 'INTERVIEW' | 'REJECT'; @IsOptional() @IsString() @Length(0, 1000) note?: string; }
export class ScheduleDto { @IsDateString() scheduledAt: string; }
export class InterviewResultDto { @IsIn(['PASSED', 'FAILED', 'NO_SHOW']) result: 'PASSED' | 'FAILED' | 'NO_SHOW'; @IsOptional() @IsString() @Length(0, 2000) notes?: string; }
export class QuestionDto { @IsString() @Length(5, 500) question: string; @IsArray() @IsString({ each: true }) options: string[]; @IsInt() @Min(0) correct: number; @IsOptional() active?: boolean; }
