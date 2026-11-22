import 'server-only';
import { caregiverFetch } from './vision';
import type { AlertConfig, AlertDelivery } from './alert-rule-types';
export async function loadAlertProgram(linkId: string): Promise<{ config: AlertConfig; deliveries: AlertDelivery[] }> {
  const root = `/caregiver/links/${encodeURIComponent(linkId)}`;
  const [config, history] = await Promise.all([caregiverFetch(root + '/alert-rules'), caregiverFetch(root + '/alert-deliveries')]);
  if (!config.ok || !history.ok) throw new Error('Alert settings are temporarily unavailable.');
  return { config: await config.json(), deliveries: (await history.json()).deliveries || [] };
}
