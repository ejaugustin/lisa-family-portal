'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { assessmentLabels, triggerOptions, type AlertConfig, type AlertDelivery, type AlertRule, type RuleDraft } from '@/lib/alert-rule-types';
import { DailyCare } from './DailyCare';
import { AlertAssistant } from './AlertAssistant';
import { FloorTestPanel } from './FloorTestPanel';
type Household = { linkId: string; name: string; config?: AlertConfig; deliveries?: AlertDelivery[]; error?: string };
const errorCopy: Record<string, string> = {
  sms_setup_required: 'First verify your number and confirm SMS consent in Settings. The senior must authorize your safety-contact role.',
  camera_sharing_required: 'This camera is not shared for this alert. Ask your loved one to review Vision family-sharing permissions.',
  threshold_exceeds_schedule: 'The interval must fit inside your monitoring hours.', threshold_too_short: 'Choose at least 30 minutes for an inactivity or conversation-gap rule.',
  rule_changed_refresh: 'This rule changed in another window. Refresh before editing again.',
  rule_changed_or_limit_reached: 'Refresh and try again. Each connection supports up to 20 rules.',
  unauthorized: 'Please sign in again to manage alerts.', billing_required: 'Finish account billing setup to manage alerts.',
  invalid_rule: 'Check the name, delivery channels, times, days, and intervals.', invalid_timezone: 'Enter a valid time zone, such as America/New_York.',
};
async function request(linkId: string, path: string, method = 'GET', input?: unknown) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 28000);
  try {
    const response = await fetch(`/api/alerts/${encodeURIComponent(linkId)}/${path}`, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json' }, signal: controller.signal,
      ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(errorCopy[data.error] || 'Alert settings could not be updated. Please try again.');
    return data;
  } finally { clearTimeout(timer); }
}
const time = (value?: string) => value ? new Date(value).toLocaleString() : 'Not yet';
function initialRule(config: AlertConfig): RuleDraft {
  return { name: 'Kitchen inactivity', kind: 'camera_inactivity', cameraId: config.cameras.find(c => c.eventsAllowed)?.cameraId || '', activity: 'any', enabled: true,
    thresholdMinutes: 360, cooldownMinutes: 60, channels: { sms: false, email: true },
    schedule: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York', start: '06:00', end: '18:00', days: [0, 1, 2, 3, 4, 5, 6] } };
}
export function AlertProgram({ households }: { households: Household[] }) {
  const [programs, setPrograms] = useState(households);
  const [selected, setSelected] = useState(households[0]?.linkId || '');
  const [draft, setDraft] = useState<(RuleDraft & { ruleId?: string }) | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const household = programs.find(h => h.linkId === selected), config = household?.config;
  const editingRuleId = draft?.ruleId, editorOpen = !!draft;
  useEffect(() => { if (editorOpen) document.getElementById('alert-rule-editor')?.scrollIntoView({ block: 'start' }); }, [editorOpen, editingRuleId]);
  async function refresh() {
    if (!selected) return;
    const [next, history] = await Promise.all([request(selected, 'rules'), request(selected, 'deliveries')]);
    setPrograms(current => current.map(h => h.linkId === selected ? { ...h, config: next, deliveries: history.deliveries, error: undefined } : h));
  }
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('linkId');
    if (requested && households.some(h => h.linkId === requested)) setSelected(requested);
  }, [households]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden && !busy) void refresh().catch(() => {}); }, 30000);
    return () => clearInterval(timer);
  }, [selected, busy]);
  async function act(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); if (success) setMessage(success); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Please try again.'); }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!draft) return;
    await act(async () => {
      const result = await request(selected, draft.ruleId ? `rules/${draft.ruleId}` : 'rules', draft.ruleId ? 'PUT' : 'POST', draft);
      setPrograms(current => current.map(h => h.linkId === selected && h.config ? { ...h, config: { ...h.config, rules: [...h.config.rules.filter(r => r.ruleId !== result.rule.ruleId), result.rule] } } : h));
      setDraft(null);
    }, 'Rule saved. New rules start observing from now; past events do not trigger a backlog of messages.');
  }
  if (!households.length) return <div className="card"><h2>Connect with your loved one first</h2><p>They control caregiver access from their own Lisa &amp; Me app. Once connected, you can choose alert rules here.</p><Link href="/care-circle">Open care circle</Link></div>;
  return <section className="alert-program" aria-label="Caregiver alert rules">
    <div className="card"><div className="alert-toolbar"><h2 style={{ margin: 0 }}>Your alert program</h2><button className="secondary" disabled={busy} onClick={() => void act(refresh, 'Status refreshed.')}>Refresh status</button></div>
      <label>Who are these alerts for?<select value={selected} disabled={busy} onChange={event => { setSelected(event.target.value); setDraft(null); setError(''); setMessage(''); }}>{programs.map(h => <option key={h.linkId} value={h.linkId}>{h.name}</option>)}</select></label>
      <p className="muted">Choose what you want to hear about, when to monitor, and how Lisa should reach you. Camera sharing and your notification consent still apply.</p>
      <p className="muted">Related matches are combined. Routine notices are spaced at least 15 minutes apart, with an additional cooldown for each rule. Explicit help requests take priority.</p>
      <p><Link href="/settings">Contact details, SMS verification, and consent</Link> · <Link href="/look-in">Open Look-In</Link></p>
      {config && <p className="muted">Email: {config.channels.email && config.deliveryAvailable.email ? 'account address ready' : 'setup required'} · SMS: {config.channels.sms && config.deliveryAvailable.sms ? 'verified number ready' : 'verification / authorization required'}</p>}
      {(household?.error || !config) && <p role="alert">{household?.error || 'Alert settings could not be loaded. Use Refresh status to try again.'}</p>}
      {config && !draft && <button disabled={busy || config.rules.length >= 20} onClick={() => { setDraft(initialRule(config)); setError(''); setMessage(''); }}>Create an alert rule</button>}
    </div>
    {error && <p role="alert" className="alert-feedback alert-error">{error}</p>}{message && <p role="status" className="alert-feedback">{message}</p>}
    {config && <AlertAssistant key={`assistant-${selected}`} linkId={selected} config={config} onDraft={value => { setDraft(value); setError(''); setMessage('Draft loaded for review. Choose whether to enable it, then save.'); }}/>}
    {draft && config && <form id="alert-rule-editor" className="card alert-rule-form" onSubmit={save}>
      <h2>{draft.ruleId ? 'Edit alert rule' : 'New alert rule'}</h2>
      <label>Rule name<input required maxLength={80} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label>
      <label>Notify me when<select value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as RuleDraft['kind'] })}>{triggerOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <p className="muted">{triggerOptions.find(option => option.value === draft.kind)?.detail}</p>
      {draft.kind.startsWith('camera_') && <label>Shared camera<select required value={draft.cameraId || ''} onChange={e => setDraft({ ...draft, cameraId: e.target.value })}><option value="">Choose a camera</option>{config.cameras.map(camera => <option key={camera.cameraId} value={camera.cameraId} disabled={draft.kind !== 'camera_offline' && !camera.eventsAllowed}>{camera.room || camera.name}{!camera.eventsAllowed ? ' (status sharing only)' : ''}</option>)}</select></label>}
      {draft.kind.startsWith('camera_') && !config.cameras.length && <p role="alert">No shared cameras are available. Your loved one can grant Camera status and Moments access in Vision → Family sharing.</p>}
      {draft.kind === 'camera_activity' && <label>Activity type<select value={draft.activity} onChange={e => setDraft({ ...draft, activity: e.target.value as RuleDraft['activity'] })}><option value="any">Any person or motion event</option><option value="person">Person detections only</option><option value="motion">Motion events</option></select></label>}
      {['camera_inactivity', 'camera_offline', 'lisa_silence'].includes(draft.kind) && <label>Interval, in minutes<input type="number" min={draft.kind === 'camera_offline' ? 5 : 30} max={1440} step={5} required value={draft.thresholdMinutes} onChange={e => setDraft({ ...draft, thresholdMinutes: Number(e.target.value) })}/><span className="muted">360 minutes = 6 hours. The interval must fit within the monitoring window.</span></label>}
      <fieldset><legend>Monitoring schedule</legend><div className="alert-grid"><label>Start<input type="time" required value={draft.schedule.start} onChange={e => setDraft({ ...draft, schedule: { ...draft.schedule, start: e.target.value } })}/></label><label>End<input type="time" required value={draft.schedule.end} onChange={e => setDraft({ ...draft, schedule: { ...draft.schedule, end: e.target.value } })}/></label></div>
        <label>Home time zone<input required value={draft.schedule.timeZone} placeholder="America/New_York" onChange={e => setDraft({ ...draft, schedule: { ...draft.schedule, timeZone: e.target.value } })}/></label>
        <div className="alert-days">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => <label key={day} className="alert-checkbox"><input type="checkbox" checked={draft.schedule.days.includes(index)} onChange={e => setDraft({ ...draft, schedule: { ...draft.schedule, days: e.target.checked ? [...draft.schedule.days, index] : draft.schedule.days.filter(d => d !== index) } })}/>{day}</label>)}</div>
        <p className="muted">An end time earlier than the start time means overnight. Select the day on which monitoring begins.</p>
      </fieldset>
      <fieldset><legend>Send to my connected caregiver account</legend><label className="alert-checkbox"><input type="checkbox" checked={draft.channels.email} disabled={!config.channels.email} onChange={e => setDraft({ ...draft, channels: { ...draft.channels, email: e.target.checked } })}/>Email</label>
        <label className="alert-checkbox"><input type="checkbox" checked={draft.channels.sms} disabled={!config.channels.sms} onChange={e => setDraft({ ...draft, channels: { ...draft.channels, sms: e.target.checked } })}/>SMS to my verified number</label>
        {!config.channels.sms && <p className="muted">SMS needs a senior-authorized safety-contact assignment, phone verification, and your consent. <Link href="/settings">Finish SMS setup</Link></p>}
      </fieldset>
      <label>Rule cooldown, in minutes<input type="number" required min={15} max={1440} step={5} value={draft.cooldownMinutes} onChange={e => setDraft({ ...draft, cooldownMinutes: Number(e.target.value) })}/></label>
      <label className="alert-checkbox"><input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })}/>Enable this rule</label>
      <div className="alert-toolbar"><button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save rule'}</button><button className="secondary" type="button" disabled={busy} onClick={() => setDraft(null)}>Cancel</button></div>
    </form>}
    {household && <DailyCare key={household.linkId} linkId={household.linkId} name={household.name}/>}
    {config && <FloorTestPanel key={`floor-${selected}`} linkId={selected} config={config}/>}
    {config && <div id="alert-rules" className="alert-rule-list"><h2>Rules for {household?.name}</h2>{!config.rules.length && <div className="card"><h3>No alert rules yet</h3><p>Create a rule above to begin monitoring. No configurable-rule messages will be sent until you enable a rule.</p></div>}
      {config.rules.map(rule => <article className="card" key={rule.ruleId}><div className="alert-toolbar"><h3 style={{ margin: 0 }}>{rule.name}</h3><span className="badge">{rule.enabled ? 'Enabled' : 'Paused'}</span></div>
        <p>{triggerOptions.find(option => option.value === rule.kind)?.label}{['camera_inactivity', 'camera_offline', 'lisa_silence'].includes(rule.kind) ? ` · ${rule.thresholdMinutes} minutes` : ''}</p>
        <p className="muted">{rule.schedule.start}–{rule.schedule.end} · {rule.schedule.timeZone} · {rule.channels.sms ? 'SMS ' : ''}{rule.channels.email ? 'Email' : ''}</p>
        <p>{assessmentLabels[rule.assessment?.reason || ''] || 'Not assessed yet — allow about a minute after saving.'}</p>
        {rule.assessment?.evaluatedAt && <p className="muted" suppressHydrationWarning>Last checked: {time(rule.assessment.evaluatedAt)}{Date.now() - Date.parse(rule.assessment.evaluatedAt) > 180000 ? ' · Status is outdated; monitoring may be interrupted.' : ''}</p>}
        {rule.assessment?.lastNotifiedAt && <p className="muted" suppressHydrationWarning>Last handled: {time(rule.assessment.lastNotifiedAt)}</p>}
        <div className="alert-toolbar"><button className="secondary" disabled={busy} onClick={() => { setDraft({ ...rule }); setError(''); }}>Edit</button>
          <button className="secondary" disabled={busy} onClick={() => void act(async () => { await request(selected, `rules/${rule.ruleId}`, 'PUT', { ...rule, enabled: !rule.enabled }); await refresh(); }, rule.enabled ? 'Rule paused.' : 'Rule enabled. The observation window starts again now.')}>{rule.enabled ? 'Pause' : 'Enable'}</button>
          <button className="secondary" disabled={busy} onClick={() => void act(async () => { const result = await request(selected, `rules/${rule.ruleId}/preview`, 'POST', {}); setMessage(`${assessmentLabels[result.reason] || result.reason}${result.evidence ? ': ' + result.evidence : ''} No messages were sent.`); }, '')}>Preview status</button>
          <button className="secondary" disabled={busy} onClick={() => { if (window.confirm(`Remove “${rule.name}”? Delivery history will remain available.`)) void act(async () => { await request(selected, `rules/${rule.ruleId}`, 'DELETE'); setPrograms(current => current.map(h => h.linkId === selected && h.config ? { ...h, config: { ...h.config, rules: h.config.rules.filter(r => r.ruleId !== rule.ruleId) } } : h)); }, 'Rule removed.'); }}>Remove</button>
        </div></article>)}
    </div>}
    <section><h2>Rule notification history</h2><p className="muted">Provider accepted means the message was accepted for sending, not confirmed delivered to a phone or inbox. Unknown outcomes are not automatically resent.</p>
      {!household?.deliveries?.length && <div className="card"><h3>No rule notifications recorded</h3><p>Review rule status and channel setup above. An empty history does not establish that your loved one is okay or that every camera is working.</p></div>}
      {household?.deliveries?.map(delivery => <article className="card" key={delivery.deliveryId}><div className="alert-toolbar"><h3>{delivery.channel.toUpperCase()}</h3><strong>{delivery.state.replaceAll('_', ' ')}</strong></div>
        <p className="muted" suppressHydrationWarning>{time(delivery.createdAt)}</p>{delivery.items.map((item, index) => <p key={index}><strong>{item.name}:</strong> {item.text}{item.concernId && <> <a href={`#${item.concernId}`}>Open care follow-up →</a></>}{item.kind === 'daily_brief' && <> <Link href="/dashboard">Open Today →</Link></>}</p>)}
        {delivery.deliveryReason && <p className="muted">{delivery.deliveryReason.replaceAll('_', ' ')}</p>}
        {delivery.acknowledgedAt ? <p className="muted" suppressHydrationWarning>Viewed: {time(delivery.acknowledgedAt)}</p> : <button className="secondary" disabled={busy} onClick={() => void act(async () => { await request(selected, `deliveries/${delivery.deliveryId}/acknowledge`, 'POST', {}); await refresh(); }, 'Notification marked viewed. Record the outcome in Care follow-up to resolve a concern.')}>Mark notification viewed</button>}
      </article>)}
    </section>
  </section>;
}
