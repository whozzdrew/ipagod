export const LEAD_STAGES = [
  "New Lead",
  "Contacted",
  "Meeting Scheduled",
  "Meeting Completed",
  "Proposal Sent",
  "Negotiation",
  "Won",
  "Lost",
] as const;

export type LeadStage = (typeof LEAD_STAGES)[number];

export const PROJECT_STATUSES = [
  "Discovery",
  "Planning",
  "Design",
  "Development",
  "Testing",
  "Review",
  "Delivered",
  "Maintenance",
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const USER_ROLES = ["Owner", "Administrator", "Sales", "Developer"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const MEETING_STATUSES = [
  "scheduled",
  "completed",
  "canceled",
  "rescheduled",
  "no_show",
] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const LOCATION_TYPES = ["google_meet", "zoom", "phone", "custom"] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const PAYMENT_STATUSES = [
  "Pending",
  "Deposit Paid",
  "Invoiced",
  "Paid",
  "Overdue",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const TASK_PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ["Todo", "In Progress", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  timezone: string;
  avatar_url: string | null;
}

export interface AgencySettings {
  id: string;
  agency_name: string;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  contact_email: string;
  contact_phone: string | null;
  website_url: string | null;
  timezone: string;
  slot_interval_minutes: number;
  min_notice_hours: number;
  max_days_advance: number;
  default_meeting_duration: number;
  booking_page_headline: string;
  booking_page_description: string;
  updated_at: string;
}

export interface MeetingType {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  location_type: LocationType;
  location_value: string | null;
  color: string;
  is_active: number;
  sort_order: number;
  created_at: string;
}

export interface BookingQuestion {
  id: string;
  meeting_type_id: string | null;
  label: string;
  field_key: string;
  field_type: "text" | "textarea" | "select" | "url" | "tel" | "email";
  options_json: string | null;
  is_required: number;
  sort_order: number;
}
