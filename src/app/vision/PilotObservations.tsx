'use client';
import { useEffect, useState } from 'react';
import type { VisionCamera } from '@/lib/vision';

export function PilotObservations({ camera }: { camera: VisionCamera }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 2000); return () => clearInterval(timer); }, []);
  const presence = camera.health?.presence;
  const sound = camera.health?.sound;
  const available = camera.status === 'online' && camera.securityState !== 'PRIVACY' && camera.securityState !== 'DISARMED' &&
    camera.health?.state !== 'camera_backgrounded';
  const fresh = available && presence && now - presence.observedAt <= 30000 && presence.observedAt <= now + 1000;
  return <div aria-label="Camera observation diagnostics">
    <p><strong>Person observation: </strong>{fresh && presence.state === 'PRESENT' ? 'Person observed in this camera view' :
      fresh && presence.state === 'NOT_OBSERVED' ? 'No person confirmed in recent usable frames' : 'Unknown — fresh usable evidence unavailable'}.
      {fresh && <> Checked {Math.max(0, Math.floor((now - presence.observedAt) / 1000))} seconds ago.</>}</p>
    <p>This does not establish whether anyone is home or identify who was seen.</p>
    {sound && <p><strong>Sound test: </strong>{available && sound.state === 'ACTIVE' && sound.observedAt && now - sound.observedAt < 30000 ?
      sound.candidate === 'ALARM_LIKE' ? 'Alarm-like test candidate' : 'Local analysis active' : sound.state === 'OFF' ? 'Off' : 'Paused or unavailable'}. Test mode sends no caregiver sound alerts.
      {available && sound.lastCandidateAt && now >= sound.lastCandidateAt && now - sound.lastCandidateAt < 300000 ?
        <> Last alarm-like test candidate: {Math.floor((now - sound.lastCandidateAt) / 1000)} seconds ago.</> : null}</p>}
  </div>;
}
