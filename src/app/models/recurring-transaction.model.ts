import { Timestamp } from '@angular/fire/firestore';
import { TransactionType } from './transaction.model';

export type FrequencyType = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurringTransaction {
  id: string;
  userId: string;
  name: string;
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string;
  description: string;
  frequency: RecurringFrequency;
  startDate: Timestamp;
  endDate?: Timestamp;
  nextOccurrence: Timestamp;
  lastProcessed?: Timestamp;
  remindDaysBefore?: number;
  salt?: string;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Longest reminder lead the picker offers. firestore.rules deliberately stops
 * at "a whole number of days, not negative": an optional field tightened to a
 * ceiling there would deny the restore of a backup written by any build that
 * ever allowed more.
 */
export const MAX_REMINDER_LEAD_DAYS = 30;

export interface RecurringFrequency {
  type: FrequencyType;
  interval: number;
  dayOfWeek?: number;
  dayOfMonth?: number;
  monthOfYear?: number;
}

export interface CreateRecurringDTO {
  name: string;
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string;
  description: string;
  frequency: RecurringFrequency;
  startDate: Date;
  endDate?: Date | null;
  remindDaysBefore?: number | null;
}

export interface RecurringOccurrence {
  recurringId: string;
  name: string;
  type: TransactionType;
  amount: number;
  currency: string;
  categoryId: string;
  date: Date;
  remindDaysBefore?: number;
}

/**
 * One walk of the schedule: the occurrences that fall inside the window, and
 * how many fell behind its floor. The two travel together because only the
 * walk that skipped them knows how many there were — a reader handed the rows
 * alone cannot tell a rule that is up to date from one that stalled in 2019.
 */
export interface UpcomingSchedule {
  occurrences: RecurringOccurrence[];
  olderCount: number;
}
