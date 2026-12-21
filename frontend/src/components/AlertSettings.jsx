import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { currentWorkspace } from '../lib/session';
import { NeedsAccount, signedInUser, useAction } from './ui';
import '../styles/bot.css';

export default function AlertSettings() {
  const user = signedInUser();
  const [s, setS] = useState(null);
  const [hook, setHook] = useState('');
  const { busy, run, note, setMsg } = useAction();
  useEffect(() => { if (user) api.settings().then(setS).catch(() => {}); }, []);
  if (!user) return <div className="pc-section"><NeedsAccount what="Alerts" /></div>;
  if (!s) return null;
  const owner = currentWorkspace()?.role === 'owner';
  const save = (patch, ok) => run(async () => setS(await api.setAlerts(patch)), ok);
  const test = async () => {
    const r = await run(() => api.testAlert());
    if (!r) return;
    const parts = [r.slack === true && 'Slack: sent', r.slack === false && 'Slack: failed, check the address', r.email === true && 'Email: sent', r.email === false && 'Email: failed. Is your address confirmed?'].filter(Boolean);
    setMsg({ ok: !!parts.length && r.slack !== false && r.email !== false, text: parts.join('. ') || 'Nothing is switched on yet.' });
  };
  return (
    <div className="pc-panel pc-section">
      <p className="pc-h">Alerts</p>
      <p className="pc-sub" style={{ marginBottom: 16 }}>Get a message when a call from your bot goes badly, or when too many do.</p>
      <fieldset disabled={!owner || busy} className="bt-form" style={{ border: 0, padding: 0, margin: 0 }}>
        {s.slack_connected ? (
          <div className="bt-row between">
            <label className="check bt-check"><input type="checkbox" checked={s.alert_slack} onChange={(e) => save({ alertSlack: e.target.checked })} />Send alerts to Slack</label>
            <button type="button" className="bt-link red" onClick={() => save({ slackWebhook: '' }, 'Slack disconnected.')}>Disconnect Slack</button>
          </div>
        ) : (
          <form className="bt-field" onSubmit={(e) => { e.preventDefault(); save({ slackWebhook: hook }, 'Slack connected. Send a test to be sure.').then(() => setHook('')); }}>
            <label htmlFor="slack">Slack webhook address</label>
            <div className="bt-copy">
              <input id="slack" className="pc-input" placeholder="https://hooks.slack.com/services/…" value={hook} onChange={(e) => setHook(e.target.value)} autoComplete="off" />
              <button className="pc-btn" disabled={!hook.trim()}>Connect</button>
            </div>
            <a className="bt-link" href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noreferrer">How to get one</a>
          </form>
        )}
        <label className="check"><input type="checkbox" disabled={!s.email_ready} checked={s.alert_email && s.email_ready} onChange={(e) => save({ alertEmail: e.target.checked })} /><span>Send alerts by email{!s.email_ready && <span className="pc-sub"> (email is not set up on this server yet)</span>}</span></label>
        <label className="check"><input type="checkbox" checked={s.weekly_summary} onChange={(e) => save({ weeklySummary: e.target.checked })} /><span>Send a summary every Monday, to Slack{s.email_ready ? ' and email' : ''}</span></label>
        <div><button type="button" className="pc-btn ghost" onClick={test}>Send a test</button></div>
      </fieldset>
      {!owner && <p className="pc-sub" style={{ marginTop: 12 }}>Only a workspace owner can change these.</p>}
      {note && <div style={{ marginTop: 14 }}>{note}</div>}
    </div>
  );
}
