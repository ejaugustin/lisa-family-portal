'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { actionLabels, outcomeLabels, type BriefSettings, type CareData, type Concern, type DailyBrief } from '@/lib/daily-care-types';

const errors: Record<string, string> = {
  another_caregiver_checking: 'Another caregiver is checking. Refresh to see the latest update, or use Take over with an explanation.',
  concern_changed: 'This concern changed in another window. Refresh before trying again.', claim_required: 'Choose “I’m checking” before recording the outcome.',
  concern_already_resolved: 'This concern was already resolved. Refresh to see the outcome.', concern_not_found: 'This concern is no longer available within your sharing permissions.',
  brief_settings_changed: 'Daily update settings changed in another window. Refresh before saving.', invalid_brief_settings: 'Check the delivery time, time zone, channels, and optional phone number. Use an international number such as +13015550123.',
  sms_setup_required: 'Finish phone verification, consent, and safety-contact authorization in Settings before enabling SMS.',
  invalid_timezone: 'Enter a valid home time zone, such as America/New_York.', resolution_details_required: 'Choose an outcome. Add a note when choosing Other.',
  unauthorized: 'Please sign in again.', billing_required: 'Finish account billing setup to use the family portal.',
};
async function request(linkId: string, suffix: string, method = 'GET', body?: unknown) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 27000);
  try {
    const response = await fetch(`/api/alerts/${encodeURIComponent(linkId)}/${suffix}`, { method, credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(errors[result.error] || 'This update could not be completed. Please refresh and try again.');
    return result;
  } finally { clearTimeout(timer); }
}
const dateTime = (value: string, timeZone: string) => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat(undefined, { timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : 'Unavailable';
const clock = (value: string, timeZone: string) => new Intl.DateTimeFormat(undefined, { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(value));
const duration = (minutes: number | null) => minutes === null ? 'Not enough records' : minutes < 1 ? 'Under a minute' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
const statusLabels: Record<string, string> = { monitoring: 'Monitoring now', offline: 'Not checking in', paused_or_private: 'Paused / Privacy', not_monitoring: 'Detection not confirmed', picture_unclear: 'Picture unclear' };

function ConcernCard({ concern, timeZone, callPhone, busy, onAction }: { concern: Concern; timeZone: string; callPhone: string; busy: boolean; onAction: (concern: Concern, action: string, extra?: Record<string, string>) => Promise<boolean> }) {
  const [editing, setEditing] = useState<'resolve' | 'take_over' | null>(null), [outcome, setOutcome] = useState('contacted_ok'), [note, setNote] = useState('');
  async function submit(event: FormEvent) { event.preventDefault(); if (editing && await onAction(concern, editing, { outcome, note })) { setEditing(null); setNote(''); } }
  return <article id={concern.concernId} className={`card care-concern care-${concern.status}`}>
    <div className="alert-toolbar"><h3>{concern.kind === 'help_requested' ? 'Help requested' : concern.kind === 'camera_offline' ? 'Camera needs attention' : concern.kind === 'lisa_silence' ? 'Conversation gap' : 'Unusual inactivity check-in'}</h3><span className={`status ${concern.status === 'resolved' ? 'on' : 'pending'}`}>{concern.status === 'open' ? 'Needs follow-up' : concern.status === 'checking' ? 'Someone is checking' : 'Resolved'}</span></div>
    <p>{concern.text}</p><p className="muted">Recorded {dateTime(concern.createdAt, timeZone)}</p>
    {concern.status === 'checking' && <p className="care-owner"><strong>{concern.claimedByMe ? 'You are checking this concern.' : `${concern.claimName || 'A caregiver'} is checking this concern.`}</strong></p>}
    {concern.status === 'resolved' && <div className="care-resolution"><strong>{outcomeLabels[concern.outcome || ''] || 'Resolution recorded'}</strong>{concern.resolutionNote && <p>{concern.resolutionNote}</p>}{concern.resolvedAt && <p className="muted">Resolved {dateTime(concern.resolvedAt, timeZone)}</p>}
      {['false_alarm', 'expected_absence'].includes(concern.outcome || '') && <p><a href="#alert-rules">Review monitoring hours and alert thresholds</a> to reduce similar interruptions.</p>}</div>}
    <div className="care-actions">
      {callPhone ? <a className="care-button secondary" href={`tel:${callPhone}`}>Call your loved one</a> : <a className="care-button secondary" href="#daily-update-settings">Add a number for one-tap calls</a>}
      <Link className="care-button secondary" href="/look-in">Open Look-In</Link>
      {concern.status === 'open' && <button disabled={busy} onClick={() => void onAction(concern, 'claim')}>I&apos;m checking</button>}
      {concern.status === 'checking' && concern.claimedByMe && <><button disabled={busy} onClick={() => { setEditing('resolve'); setNote(''); }}>Record outcome</button><button className="secondary" disabled={busy} onClick={() => void onAction(concern, 'release')}>Let someone else check</button></>}
      {concern.status === 'checking' && !concern.claimedByMe && <button className="secondary" disabled={busy} onClick={() => { setEditing('take_over'); setNote(''); }}>Take over follow-up</button>}
      {concern.status === 'resolved' && <button className="secondary" disabled={busy} onClick={() => void onAction(concern, 'reopen')}>Reopen concern</button>}
    </div>
    {editing && <form className="care-outcome-form" onSubmit={submit}>
      <h4>{editing === 'resolve' ? 'What happened?' : 'Explain the handoff'}</h4>
      {editing === 'resolve' && <label>Outcome<select value={outcome} onChange={e => setOutcome(e.target.value)}>{Object.entries(outcomeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
      <label>{editing === 'take_over' ? 'Why are you taking over?' : 'Follow-up note (optional unless Other)'}<textarea maxLength={500} required={editing === 'take_over' || outcome === 'other'} value={note} onChange={e => setNote(e.target.value)} rows={3}/></label>
      <p className="muted">This note is visible to connected caregivers who have access to this concern. Recording a resolution does not send a message or place a call.</p>
      <div className="care-actions"><button disabled={busy} type="submit">{busy ? 'Saving…' : editing === 'resolve' ? 'Save resolution' : 'Take over'}</button><button className="secondary" disabled={busy} type="button" onClick={() => setEditing(null)}>Cancel</button></div>
    </form>}
    <details className="care-timeline"><summary>Follow-up timeline</summary><ol>{concern.timeline.map((entry, index) => <li key={index}><strong>{entry.actor}</strong> {actionLabels[entry.action] || entry.action}<span className="muted"> · {dateTime(entry.at, timeZone)}</span>{entry.outcome && <p>{outcomeLabels[entry.outcome] || entry.outcome}</p>}{entry.note && <p>{entry.note}</p>}</li>)}</ol></details>
  </article>;
}

export function DailyCare({ linkId, name, compact = false }: { linkId: string; name: string; compact?: boolean }) {
  const [brief, setBrief] = useState<DailyBrief | null>(null), [care, setCare] = useState<CareData | null>(null), [settings, setSettings] = useState<BriefSettings | null>(null), [draft, setDraft] = useState<BriefSettings | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const handledHash = useRef('');
  const refresh = useCallback(async () => {
    const [nextBrief, nextCare, nextSettings] = await Promise.all([request(linkId, 'brief'), compact ? Promise.resolve(null) : request(linkId, 'concerns'), compact ? Promise.resolve(null) : request(linkId, 'brief-settings')]);
    setBrief(nextBrief); if (nextCare) setCare(nextCare); if (nextSettings) setSettings(nextSettings.settings);
  }, [linkId, compact]);
  useEffect(() => { let live = true; setBrief(null); setCare(null); setDraft(null); setError('');
    void refresh().catch(() => { if (live) setError('Today’s brief is temporarily unavailable. Please refresh.'); });
    const timer = setInterval(() => { if (!document.hidden) void refresh().catch(() => { if (live) setError('Updates are interrupted. The last displayed information may be out of date.'); }); }, 60000);
    return () => { live = false; clearInterval(timer); };
  }, [refresh]);
  useEffect(() => {
    if (compact || !care || !settings) return;
    const reveal = () => {
      const id = window.location.hash.slice(1);
      if (!id || handledHash.current === id || !(id.startsWith('concern-') || ['care-concerns', 'daily-update-settings'].includes(id))) return;
      const target = document.getElementById(id);
      if (!target) return;
      const disclosure = target.closest('details'); if (disclosure) disclosure.open = true;
      handledHash.current = id; target.scrollIntoView({ block: 'start' });
    };
    reveal(); window.addEventListener('hashchange', reveal); return () => window.removeEventListener('hashchange', reveal);
  }, [care, settings, compact]);
  async function act(action: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(success); return true; } catch (caught) { setError(caught instanceof Error ? caught.message : 'Please try again.'); return false; } finally { setBusy(false); }
  }
  async function action(concern: Concern, action: string, extra = {}) {
    return act(async () => { const result = await request(linkId, `concerns/${concern.concernId}/actions`, 'POST', { action, version: concern.version, ...extra });
      setCare(current => current ? { ...current, concerns: current.concerns.map(c => c.concernId === concern.concernId ? result.concern : c) } : current);
      await refresh().catch(() => setError('Your change was saved. The brief could not be refreshed yet.'));
    }, action === 'resolve' ? 'Resolution recorded. The timeline and care measures have been updated.' : action === 'claim' || action === 'take_over' ? 'Your care circle can now see that you are checking.' : 'Concern updated.');
  }
  async function saveSettings(event: FormEvent) { event.preventDefault(); if (!draft) return;
    await act(async () => { const result = await request(linkId, 'brief-settings', 'PUT', draft); setSettings(result.settings); setDraft(null); await refresh().catch(() => setError('Preferences were saved. The brief could not be refreshed yet.')); }, 'Daily update preferences saved. No test notification was sent.');
  }
  const active = care?.concerns.filter(c => c.status !== 'resolved') || [], resolved = care?.concerns.filter(c => c.status === 'resolved') || [];
  const zone = brief?.timeZone || settings?.timeZone || 'America/New_York';
  return <section className="daily-care" aria-label={`Daily care for ${name}`}>
    <div className="card care-brief"><div className="alert-toolbar"><div><span className="care-eyebrow">Today, together</span><h2>{name}&apos;s day, at a glance</h2></div><button className="secondary" disabled={busy} onClick={() => void act(refresh, 'Brief refreshed.')}>Refresh brief</button></div>
      {!brief && !error && <p role="status">Gathering recorded activity and camera status…</p>}
      {brief && <>
        <p className="muted">Updated {dateTime(brief.generatedAt, zone)} · {zone}</p>
        {Date.now() - Date.parse(brief.generatedAt) > 180000 && <p className="care-gap">This brief is out of date. Refresh before relying on the latest status.</p>}
        <div className="care-conversation"><h3>Conversation with Lisa</h3><p>{brief.lastConversationAt ? `Most recent recorded conversation today: ${clock(brief.lastConversationAt, zone)}.` : 'No conversation with Lisa is recorded today.'}</p>{!brief.lastConversationAt && <p className="muted">This does not tell us whether their phone is online.</p>}</div>
        <h3>Shared view of home</h3>{!brief.cameras.length && <p>No cameras are currently shared with you. Lisa can still be used without cameras.</p>}
        <div className="care-camera-list">{brief.cameras.map(camera => <div key={camera.cameraId} className="care-camera"><div className="alert-toolbar"><strong>{camera.room}</strong><span className={`status ${camera.status === 'monitoring' ? 'on' : camera.status === 'offline' ? 'off' : 'pending'}`}>{statusLabels[camera.status] || 'Status unavailable'}</span></div>
          <p>{!camera.eventsAllowed ? 'Activity sharing is not enabled for this camera.' : camera.activityCount === null ? 'Activity history could not be loaded.' : camera.activityCount ? `${camera.historyComplete ? '' : 'At least '}${camera.activityCount} person or motion events recorded today.` : 'No person or motion events recorded today.'}</p>
          {camera.lastActivityAt && <p className="muted">{camera.firstActivityAt && camera.historyComplete ? `First recorded at ${clock(camera.firstActivityAt, zone)} · ` : ''}Latest at {clock(camera.lastActivityAt, zone)}</p>}
          {camera.status !== 'monitoring' && <p className="care-gap">{camera.lastSeenAt ? `Last camera check-in: ${dateTime(camera.lastSeenAt, zone)}.` : 'No camera check-in is available.'} This is a coverage gap, not evidence of human inactivity.</p>}
          {!camera.historyComplete && camera.eventsAllowed && <p className="muted">History is incomplete. No absence conclusion is made.</p>}
        </div>)}</div>
        {!brief.cameraListComplete && <p className="care-gap">Some camera status records could not be included.</p>}
        <div className="care-next-step"><strong>{brief.unresolvedCount ? `${brief.unresolvedCount} concern${brief.unresolvedCount === 1 ? '' : 's'} awaiting resolution` : 'No open concerns in available records'}</strong><p>{brief.enabledRuleCount ? `${brief.enabledRuleCount} alert rule${brief.enabledRuleCount === 1 ? '' : 's'} enabled for your connection.` : 'You have no enabled alert rules. Create rules to begin monitoring for concerns.'}</p><Link href={compact ? `/alerts?linkId=${encodeURIComponent(linkId)}#care-concerns` : '#care-concerns'}>{brief.unresolvedCount ? 'Review concerns and next steps →' : compact ? 'Set up alerts and daily updates →' : 'Review care follow-up →'}</Link></div>
        <p className="muted care-coverage-note">{brief.coverageNote}</p>
      </>}
    </div>
    {error && <p className="alert-feedback alert-error" role="alert">{error}</p>}{message && <p className="alert-feedback" role="status">{message}</p>}
    {!compact && care && <section id="care-concerns"><div className="alert-toolbar"><div><span className="care-eyebrow">A clear next step</span><h2>Care follow-up</h2></div><span>{active.length} open / checking</span></div><p className="muted">Connected caregivers with the right sharing permissions see the same concern and follow-up timeline.</p>
      {!active.length && <div className="card"><h3>Nothing awaiting follow-up in available records</h3><p>New inactivity, camera-status, conversation-gap, or help-request alerts appear here. Routine activity updates do not create a concern.</p></div>}
      {active.map(concern => <ConcernCard key={concern.concernId} concern={concern} timeZone={zone} callPhone={settings?.callPhone || ''} busy={busy} onAction={action}/>)}
      {!!resolved.length && <details className="care-resolved"><summary>Resolved concerns ({resolved.length})</summary>{resolved.map(concern => <ConcernCard key={concern.concernId} concern={concern} timeZone={zone} callPhone={settings?.callPhone || ''} busy={busy} onAction={action}/>)}</details>}
      <div className="card care-measures"><h3>How follow-up is working · past 7 days</h3><div className="care-stats"><div><strong>{duration(care.metrics.medianResponseMinutes)}</strong><span>Median first response</span></div><div><strong>{duration(care.metrics.medianResolutionMinutes)}</strong><span>Median resolution</span></div><div><strong>{care.metrics.resolved} / {care.metrics.concerns}</strong><span>Concerns resolved</span></div><div><strong>{care.metrics.markedUnnecessary}</strong><span>Marked unnecessary / expected absence</span></div></div><p className="muted">{care.metrics.messagesAccepted} of your messages accepted by the provider. Measures reflect recorded concerns and caregiver updates; there is no improvement comparison until enough history is available.</p>{!care.historyComplete && <p className="care-gap">Some history is outside this view. Counts and measures use the available records.</p>}</div>
    </section>}
    {!compact && settings && <details id="daily-update-settings" className="card care-settings"><summary>Daily updates &amp; one-tap calling</summary><p>One combined daily brief at your chosen time. Delivery starts only after you enable it and save.</p>
      {!draft ? <><p>{settings.enabled ? `Daily brief enabled at ${settings.deliveryTime} · ${settings.timeZone} · ${settings.channels.email ? 'Email ' : ''}${settings.channels.sms ? 'SMS' : ''}` : 'Daily delivery is off. The portal brief is always available.'}</p><button className="secondary" onClick={() => setDraft({ ...settings, channels: { ...settings.channels } })}>Edit daily preferences</button></> : <form onSubmit={saveSettings}>
        <label className="alert-checkbox"><input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })}/>Send me a daily brief</label>
        <div className="alert-grid"><label>Delivery time<input type="time" required value={draft.deliveryTime} onChange={e => setDraft({ ...draft, deliveryTime: e.target.value })}/></label><label>Home time zone<input required value={draft.timeZone} onChange={e => setDraft({ ...draft, timeZone: e.target.value })}/></label></div>
        <label className="alert-checkbox"><input type="checkbox" checked={draft.channels.email} onChange={e => setDraft({ ...draft, channels: { ...draft.channels, email: e.target.checked } })}/>Email</label><label className="alert-checkbox"><input type="checkbox" checked={draft.channels.sms} onChange={e => setDraft({ ...draft, channels: { ...draft.channels, sms: e.target.checked } })}/>SMS to my verified number</label>
        <p className="muted">SMS uses the same verification, consent, and safety-contact requirements as alert rules. <Link href="/settings">Review contact setup</Link></p>
        <label>Number you use to call {name} (optional)<input type="tel" value={draft.callPhone} placeholder="+13015550123" maxLength={16} onChange={e => setDraft({ ...draft, callPhone: e.target.value.replace(/[\s()-]/g, '') })}/></label><p className="muted">Saved for your one-tap Call button. Lisa does not call or text this number automatically.</p>
        <div className="care-actions"><button disabled={busy} type="submit">{busy ? 'Saving…' : 'Save daily preferences'}</button><button disabled={busy} type="button" className="secondary" onClick={() => setDraft(null)}>Cancel</button></div>
      </form>}
    </details>}
  </section>;
}
