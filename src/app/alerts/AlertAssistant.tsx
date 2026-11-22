'use client';
import { useState, type FormEvent } from 'react';
import { triggerOptions, type RuleDraft, type AlertConfig } from '@/lib/alert-rule-types';
type Message = { role: 'user' | 'assistant'; content: string };
const examples = ['Text me if the kitchen has no activity from 6 am to noon.', 'Email me if Mom has not talked to Lisa for 4 hours between 8 am and 8 pm.', 'Text me if you see someone on the floor.'];
export async function assistantRequest(linkId: string, suffix: string, method = 'GET', body?: unknown) {
  const timeout = new AbortController(), timer = setTimeout(() => timeout.abort(), 27000);
  try {
    const response = await fetch(`/api/alerts/${encodeURIComponent(linkId)}/${suffix}`, { method, cache: 'no-store', credentials: 'same-origin', signal: timeout.signal,
      headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json().catch(() => ({}));
    const copy: Record<string, string> = { assistant_slow_down: 'Please wait a few seconds before asking again.', connection_changed: 'Your connection changed. Refresh to check access.',
      camera_sharing_required: 'Camera sharing changed. Refresh to see the available rooms.', floor_sharing_required: 'This test needs Camera status, Moments, and Live view sharing for the selected camera.',
      floor_test_already_active: 'A test is already running for this camera. Stop it before starting another.', floor_test_only: 'Only test mode is available. Caregiver notifications cannot be enabled.',
      floor_test_changed: 'This test changed in another window. Refresh before trying again.', invalid_floor_review: 'Choose a review label and keep the note under 500 characters.',
      unauthorized: 'Please sign in again.', billing_required: 'Finish account billing setup to continue.', invalid_timezone: 'Enter a valid home time zone, such as America/New_York.', invalid_assistant_request: 'This request is too long or incomplete. Start a new request or use the manual editor.' };
    if (!response.ok) throw new Error(copy[result.error] || 'Lisa could not complete this request. Please try again. The manual rule editor is still available.');
    return result;
  } finally { clearTimeout(timer); }
}
export function AlertAssistant({ linkId, config, onDraft }: { linkId: string; config: AlertConfig; onDraft: (draft: RuleDraft) => void }) {
  const [messages, setMessages] = useState<Message[]>([]), [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [result, setResult] = useState<{ intent: string; drafts: RuleDraft[] } | null>(null);
  const [homeZone, setHomeZone] = useState(config.rules[0]?.schedule.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York');
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!text.trim() || busy) return;
    const next: Message[] = [...messages, { role: 'user', content: text.trim() }];
    setMessages(next); setText(''); setBusy(true); setError(''); setResult(null);
    try {
      const answer = await assistantRequest(linkId, 'assistant', 'POST', { messages: next, timeZone: homeZone });
      setMessages([...next, { role: 'assistant', content: answer.reply }]); setResult(answer);
    } catch (caught) { setMessages(messages); setText(next.at(-1)!.content); setError(caught instanceof Error ? caught.message : 'Please try again.'); }
    finally { setBusy(false); }
  }
  function openFloorPanel() { const panel = document.getElementById('floor-test-panel') as HTMLDetailsElement | null; if (panel) { panel.open = true; panel.scrollIntoView({ block: 'start' }); } }
  return <section className="card alert-assistant" aria-label="Conversational alert setup"><span className="care-eyebrow">Set it up with Lisa</span><h2>Tell Lisa what you want to hear about</h2>
    <p>Describe a concern in your own words. Lisa will ask for missing details and prepare a draft for you to review. Nothing is enabled or sent from this conversation.</p>
    <label>Home time zone<input required value={homeZone} onChange={event => setHomeZone(event.target.value)} placeholder="America/New_York"/></label>
    {!messages.length && <div className="assistant-examples">{examples.map(example => <button key={example} className="secondary" disabled={busy} onClick={() => setText(example)}>{example}</button>)}</div>}
    <div className="assistant-conversation" aria-live="polite" aria-label="Setup conversation">{messages.map((message, index) => <div className={`assistant-message assistant-${message.role}`} key={index}><strong>{message.role === 'user' ? 'You' : 'Lisa'}</strong><p>{message.content}</p></div>)}{busy && <p role="status">Lisa is preparing a response…</p>}</div>
    {error && <p className="alert-feedback alert-error" role="alert">{error}</p>}
    {result?.drafts.map((draft, index) => <div className="assistant-draft" key={index}><span className="status pending">Draft only · not enabled</span><h3>{draft.name}</h3><p>{triggerOptions.find(option => option.value === draft.kind)?.label}{draft.cameraId ? ` · ${config.cameras.find(c => c.cameraId === draft.cameraId)?.room || 'Shared camera'}` : ''}</p><p>{draft.schedule.start}–{draft.schedule.end} · {draft.schedule.timeZone} · {draft.channels.sms ? 'SMS ' : ''}{draft.channels.email ? 'Email' : ''} · cooldown {draft.cooldownMinutes} min</p><p>{draft.schedule.days.map(day => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]).join(', ')}{['camera_inactivity', 'camera_offline', 'lisa_silence'].includes(draft.kind) ? ` · interval ${draft.thresholdMinutes} minutes` : ''}</p><p className="muted">Review the interval, days, sharing, and delivery channels in the editor. Choose whether to enable it before saving.</p><button onClick={() => onDraft({ ...draft, enabled: false })}>Review this rule</button></div>)}
    {result?.intent === 'floor_test' && <button className="secondary" onClick={openFloorPanel}>Open person-on-floor test panel</button>}
    {messages.length < 9 ? <form onSubmit={submit}><label>Your request<textarea rows={3} maxLength={2500} required value={text} onChange={event => setText(event.target.value)} placeholder="For example: email me if the foyer camera stops checking in for 15 minutes, from 6 am to 10 pm."/></label><div className="care-actions"><button type="submit" disabled={busy || !text.trim()}>{busy ? 'Preparing…' : 'Ask Lisa to help set this up'}</button>{!!messages.length && <button type="button" className="secondary" disabled={busy} onClick={() => { setMessages([]); setResult(null); setError(''); setText(''); }}>Start a new request</button>}</div></form> : <button className="secondary" onClick={() => { setMessages([]); setResult(null); }}>Start a new request</button>}
    <p className="muted">This assistant configures supported rules. It does not watch the home, read private conversations, or place calls.</p>
  </section>;
}
