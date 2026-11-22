'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { assistantRequest } from './AlertAssistant';
import type { AlertConfig } from '@/lib/alert-rule-types';
type Test = { observationId: string; cameraId: string; version: number; active: boolean; lastStatus?: string; lastCheckedAt?: string; lastComparisonAt?: string; endsAtISO: string };
type Observation = { observationId: string; capturedAtISO: string; model: string; reviewVersion: number; review?: { label: string; note: string }; frameTimes: string[];
  assessment: { state: string; frames: { frameIndex: number; evidence: string; confidence: string }[] } };
type Results = { observations: Observation[]; truncated: boolean; validation: { reviewedPairs: number; possibleCandidates: number; falseCandidates: number; missedOrUncertain: number } };
const labels: Record<string, string> = { waiting_for_first_check: 'Waiting for the first scheduled check', collecting_more_frames: 'Collecting a second fresh snapshot', waiting_for_next_snapshot: 'Waiting for a new snapshot',
  waiting_for_next_comparison: 'Waiting for the next comparison', waiting_for_fresh_snapshot: 'No recent snapshot available', camera_not_monitoring: 'Camera paused, offline, or not monitoring', picture_unclear: 'Picture unclear — no conclusion',
  analysis_unavailable: 'Analysis unavailable — no conclusion', daily_test_budget_reached: 'Shared daily test limit reached', sharing_not_authorized: 'Sharing unavailable — test stopped', stopped_by_caregiver: 'Stopped by you', ended: 'Test period ended',
  possible_person_on_floor: 'Possible person on the floor · test observation', no_person_on_floor: 'No person on the floor identified in these sampled frames', uncertain: 'Uncertain — review the evidence' };
const stamp = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'Not yet';
function ObservationCard({ linkId, testId, observation, onSaved }: { linkId: string; testId: string; observation: Observation; onSaved: () => Promise<void> }) {
  const [frames, setFrames] = useState<{ capturedAtISO: string; url: string }[]>([]), [label, setLabel] = useState(observation.review?.label || 'unclear'), [note, setNote] = useState(observation.review?.note || '');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState('');
  const [dirty, setDirty] = useState(false), [baseVersion, setBaseVersion] = useState(observation.reviewVersion);
  useEffect(() => { if (!dirty) { setLabel(observation.review?.label || 'unclear'); setNote(observation.review?.note || ''); setBaseVersion(observation.reviewVersion); } }, [observation.reviewVersion, dirty]);
  async function evidence() { setBusy(true); setError(''); try { const result = await assistantRequest(linkId, `floor-tests/${testId}/observations/${observation.observationId}/evidence`); setFrames(result.frames); } catch { setFrames([]); setError('Evidence images are unavailable or sharing changed. Refresh the test.'); } finally { setBusy(false); } }
  async function review(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setSaved('');
    try { await assistantRequest(linkId, `floor-tests/${testId}/observations/${observation.observationId}/review`, 'POST', { version: baseVersion, label, note }); setSaved('Review saved. Caregiver notifications remain disabled.'); await onSaved().catch(() => setError('Review was saved. Refresh to update the results.')); setDirty(false); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Review could not be saved.'); } finally { setBusy(false); }
  }
  return <article className="floor-observation"><h4>{labels[observation.assessment.state] || 'Test observation'}</h4><p className="muted">{stamp(observation.capturedAtISO)} · {observation.model} · two sampled frames</p>
    {observation.assessment.frames.map(frame => <p key={frame.frameIndex}><strong>Frame {frame.frameIndex + 1}:</strong> {frame.evidence}</p>)}
    <button className="secondary" disabled={busy} onClick={() => void evidence()}>{frames.length ? 'Refresh evidence links' : 'Review the two images'}</button>
    {!!frames.length && <div className="floor-evidence">{frames.map((frame, index) => <figure key={index}><img src={frame.url} alt={`Test camera snapshot ${index + 1}`} referrerPolicy="no-referrer" onError={() => setError('An evidence image expired or is no longer available. Refresh evidence links.')}/><figcaption>Frame {index + 1} · {stamp(frame.capturedAtISO)}</figcaption></figure>)}</div>}
    <form onSubmit={review}><label>What do the images actually show?<select value={label} onChange={event => { setLabel(event.target.value); setDirty(true); }}><option value="unclear">Unclear / cannot judge</option><option value="person_on_floor">A person appears on the floor</option><option value="not_on_floor">No person on the floor</option></select></label>
      <label>Test note (optional)<textarea rows={2} maxLength={500} value={note} onChange={event => { setNote(event.target.value); setDirty(true); }}/></label><button disabled={busy} type="submit">{busy ? 'Saving…' : 'Save test review'}</button></form>
    {error && <p role="alert" className="alert-feedback alert-error">{error}</p>}{saved && <p role="status">{saved}</p>}
  </article>;
}
export function FloorTestPanel({ linkId, config }: { linkId: string; config: AlertConfig }) {
  const [tests, setTests] = useState<Test[]>([]), [selected, setSelected] = useState(''), [results, setResults] = useState<Results | null>(null);
  const [cameraId, setCameraId] = useState(config.cameras.find(camera => camera.floorTestAllowed)?.cameraId || ''), [durationHours, setDuration] = useState(1), [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const justStarted = useRef<{ id: string; until: number } | null>(null);
  const loadResults = useCallback(async () => { if (selected) setResults(await assistantRequest(linkId, `floor-tests/${selected}/observations`)); }, [linkId, selected]);
  const load = useCallback(async () => {
    const response = await assistantRequest(linkId, 'floor-tests'); setTests(response.tests);
    if (selected && response.tests.some((test: Test) => test.observationId === selected)) await loadResults();
    else if (selected && !(justStarted.current?.id === selected && justStarted.current.until > Date.now())) { setSelected(''); setResults(null); }
  }, [linkId, selected, loadResults]);
  useEffect(() => { void load().catch(() => setError('Test status could not be loaded. Use Refresh tests to retry.'));
    const timer = setInterval(() => { if (!document.hidden) void load().catch(() => setError('Test updates are interrupted. Refresh before relying on the latest status.')); }, 30000);
    return () => clearInterval(timer);
  }, [load]);
  async function start(event: FormEvent) { event.preventDefault(); if (!understood) return; setBusy(true); setError(''); setMessage('');
    try { const result = await assistantRequest(linkId, 'floor-tests', 'POST', { cameraId, durationHours, mode: 'test_only', notificationsEnabled: false }); justStarted.current = { id: result.test.observationId, until: Date.now() + 5000 }; setTests(current => [result.test, ...current]); setSelected(result.test.observationId); setUnderstood(false); setMessage('Test started. Waiting for two distinct fresh snapshots. No caregiver notifications can be sent.'); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Test could not start.'); } finally { setBusy(false); }
  }
  async function stop(test: Test) { setBusy(true); setError(''); try { await assistantRequest(linkId, `floor-tests/${test.observationId}/stop`, 'POST', { version: test.version }); await load(); setMessage('Test stopped. Its existing observations remain available for review.'); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not stop this test.'); } finally { setBusy(false); } }
  const current = tests.find(test => test.observationId === selected);
  return <details id="floor-test-panel" className="card floor-test-panel"><summary>Experimental person-on-floor tests · notifications disabled</summary>
    <div className="floor-test-banner"><strong>Test mode only</strong><p>Possible observations are recorded for review. This does not establish that a fall happened. These tests cannot send SMS, email, push notifications, or create care concerns.</p></div>
    <p>Uses two small snapshots, without audio or face identification, roughly every two minutes when fresh images are available. Tests stop after the selected duration. Keep the camera app open and the floor area in view.</p>
    <p className="muted">Requires Camera status, Moments, and Live view sharing. The household has a shared limit of 120 comparisons per day. Test records expire after 7 days; evidence images may become unavailable sooner.</p>
    <form onSubmit={start}><label>Shared camera<select required value={cameraId} onChange={event => setCameraId(event.target.value)}><option value="">Choose a camera</option>{config.cameras.map(camera => <option disabled={!camera.floorTestAllowed || tests.some(test => test.active && test.cameraId === camera.cameraId)} key={camera.cameraId} value={camera.cameraId}>{camera.room || camera.name}{!camera.floorTestAllowed ? ' (sharing required)' : ''}</option>)}</select></label>
      <label>Test duration<select value={durationHours} onChange={event => setDuration(Number(event.target.value))}><option value={1}>1 hour</option><option value={2}>2 hours</option><option value={4}>4 hours</option></select></label>
      <label className="alert-checkbox"><input type="checkbox" required checked={understood} onChange={event => setUnderstood(event.target.checked)}/>I understand this is a test and will not send caregiver alerts.</label>
      <div className="care-actions"><button disabled={busy || !cameraId || !understood} type="submit">{busy ? 'Starting…' : 'Start a test'}</button><button className="secondary" disabled={busy} type="button" onClick={() => { setError(''); void load().catch(() => setError('Test status could not be refreshed.')); }}>Refresh tests</button></div>
    </form>
    {error && <p className="alert-feedback alert-error" role="alert">{error}</p>}{message && <p className="alert-feedback" role="status">{message}</p>}
    {!!tests.length && <label>Review a test<select value={selected} onChange={event => { setSelected(event.target.value); setResults(null); }}><option value="">Choose a test</option>{tests.map(test => <option key={test.observationId} value={test.observationId}>{config.cameras.find(camera => camera.cameraId === test.cameraId)?.room || 'Shared camera'} · {test.active ? 'Running' : 'Ended'} · ends {stamp(test.endsAtISO)}</option>)}</select></label>}
    {current && <div className="floor-test-status"><h3>{current.active ? 'Test running' : 'Test ended'}</h3><p>{labels[current.lastStatus || ''] || current.lastStatus || 'Waiting for a scheduled check'}</p><p className="muted">Last check: {stamp(current.lastCheckedAt)} · Last comparison: {stamp(current.lastComparisonAt)}</p>
      {current.lastCheckedAt && Date.now() - Date.parse(current.lastCheckedAt) > 180000 && current.active && <p className="care-gap">This test has not checked recently. Sampling may be interrupted.</p>}
      {current.active && <button className="secondary" disabled={busy} onClick={() => void stop(current)}>Stop this test</button>}
    </div>}
    {results && <><div className="floor-validation"><h3>Field review · notifications remain disabled</h3><p>{results.validation.reviewedPairs} labeled pairs · {results.validation.possibleCandidates} possible candidates · {results.validation.falseCandidates} rejected candidates · {results.validation.missedOrUncertain} missed or uncertain cases marked by you</p>
      <p className="muted">Review ordinary movement, kneeling or exercise, empty rooms, low light, occlusion, and stationary scenes. Label negative results too. Do not ask anyone to fall. These counts do not establish real-world accuracy. Notifications require a separate validated rollout; this panel cannot enable them.</p>{results.truncated && <p className="care-gap">Only the most recent 100 observations are shown. Counts apply to this view.</p>}</div>
      {!results.observations.length && <p>No comparisons recorded yet. Allow time for two fresh snapshots and the scheduled test check.</p>}
      {results.observations.map(observation => <ObservationCard key={observation.observationId} linkId={linkId} testId={selected} observation={observation} onSaved={loadResults}/>)}
    </>}
  </details>;
}
