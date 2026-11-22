export type AlertKind = 'camera_activity' | 'camera_inactivity' | 'camera_offline' | 'lisa_silence' | 'lisa_contact' | 'help_requested';
export type RuleDraft = { name: string; kind: AlertKind; cameraId?: string; activity: 'any' | 'person' | 'motion'; enabled: boolean;
  thresholdMinutes: number; cooldownMinutes: number; channels: { sms: boolean; email: boolean };
  schedule: { timeZone: string; start: string; end: string; days: number[] }; version?: number };
export type AlertRule = RuleDraft & { ruleId: string; version: number; activatedAt: string; assessment?: { reason?: string; evaluatedAt?: string; lastNotifiedAt?: string; coverageSince?: string } | null };
export type AlertConfig = { rules: AlertRule[]; cameras: { cameraId: string; room: string; name: string; eventsAllowed: boolean; floorTestAllowed?: boolean }[]; channels: { sms: boolean; email: boolean }; deliveryAvailable: { sms: boolean; email: boolean } };
export type AlertDelivery = { deliveryId: string; channel: 'sms' | 'email'; state: string; createdAt: string; deliveryReason?: string; acknowledgedAt?: string; items: { ruleId: string; name: string; kind: string; text: string; concernId?: string }[] };
export const triggerOptions: { value: AlertKind; label: string; detail: string }[] = [
  { value: 'camera_activity', label: 'Camera detects activity', detail: 'Activity or a person detected by a shared camera.' },
  { value: 'camera_inactivity', label: 'No camera activity for a while', detail: 'Requires continuous healthy camera checks. Offline, paused, or unclear cameras do not count as inactivity.' },
  { value: 'camera_offline', label: 'Camera stops checking in', detail: 'A camera-status notice, separate from your loved one’s activity.' },
  { value: 'lisa_silence', label: 'No recent conversation with Lisa', detail: 'No conversation recorded in the selected interval; not proof that anyone is unsafe or that the phone is online.' },
  { value: 'lisa_contact', label: 'A conversation with Lisa is recorded', detail: 'An update that a conversation occurred. No transcript or private conversation content is shared.' },
  { value: 'help_requested', label: 'Help is explicitly requested in Lisa', detail: 'A recorded “needs help” response to a Lisa check-in. Existing safety notices are deduplicated.' },
];
export const assessmentLabels: Record<string, string> = {
  disabled: 'Paused', sharing_not_authorized: 'Sharing permission is unavailable', outside_schedule: 'Outside monitoring hours',
  camera_paused_or_private: 'Camera paused or in Privacy mode', camera_online: 'Camera is checking in', warming_up: 'Waiting for the selected interval',
  camera_offline: 'Camera is offline — inactivity is not evaluated', camera_not_monitoring: 'Camera is not actively monitoring', event_history_incomplete: 'Event history incomplete — no inactivity conclusion',
  waiting_for_event: 'Monitoring for a matching event', camera_image_uncertain: 'Camera picture is unclear — inactivity is not evaluated',
  building_healthy_camera_coverage: 'Building the required healthy camera observation window', activity_detected: 'Recent activity detected',
  waiting_for_help_request: 'Waiting for an explicit help response', waiting_for_conversation: 'Waiting for a recorded conversation',
  conversation_recent_or_warming_up: 'Recent conversation, or the interval is not complete', already_notified: 'This occurrence was already handled',
  cooldown: 'In the rule’s notification cooldown', alert_due: 'A matching condition was recorded', notification_provider_accepted: 'Notification accepted by the provider',
  notification_requires_review: 'Check delivery history — notification needs review', monitoring_temporarily_unavailable: 'Monitoring temporarily unavailable',
  concern_already_resolved: 'This occurrence was already resolved by your care circle',
};
