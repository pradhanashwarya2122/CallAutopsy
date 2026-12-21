import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, CONTACT_LINK } from '../lib/contact';
import PageChrome from '../components/PageChrome';
import '../styles/bot.css';

const Contact = () => <a href={CONTACT_LINK}>{CONTACT_EMAIL}</a>;

export function Privacy() {
  return (
    <PageChrome title="Privacy" tagline="What happens to a call you upload, in plain words. Last updated 22 December 2026.">
      <div className="pc-panel bt-text">
        <h2 style={{ marginTop: 0 }}>What is kept</h2>
        <ul>
          <li>The recording, the transcript, and the report.</li>
          <li>The company facts you add, and your settings.</li>
          <li>With an account: your email address, your name if you give one, and a scrambled (hashed) form of your password. Keys for Twilio, Vapi, Retell and Slack are stored encrypted.</li>
        </ul>
        <p>Card numbers, email addresses and phone numbers are detected and removed from transcripts before they are saved. This is automatic and can miss some. Names, addresses and anything else people say stay in, and the recording itself is kept as it is.</p>
        <h2>Who else handles it</h2>
        <ul>
          <li>Deepgram turns the recording into text. If it is unavailable, OpenAI does.</li>
          <li>OpenAI reads the cleaned transcript and your company facts to find mistakes.</li>
          <li>Railway runs the server and database, and Cloudflare delivers the website. The typeface loads from Google Fonts.</li>
          <li>Resend delivers emails, and Slack receives alerts, only if those are switched on.</li>
        </ul>
        <p>Your calls are not sold, and not used for advertising or to train models by us. The companies above have their own terms.</p>
        <h2>How long</h2>
        <p>New calls are deleted after 90 days unless you choose another time in <Link to="/account">Account</Link>. You can delete one call, everything, or your account at any time. Deletion removes the recording, transcript and report from our database right away; the hosting provider's backups may hold copies a little longer.</p>
        <h2>Without an account</h2>
        <p>Your calls are tied to a random key stored in your browser. Anyone who has that key can open them, and clearing your browser data loses them. If you want them deleted, do it from each call's page first, or create an account.</p>
        <h2>In your browser</h2>
        <p>No tracking and no advertising cookies. The site stores that key, and your sign-in, in the browser's local storage. Your network address is held in memory for up to an hour to prevent abuse.</p>
        <h2>Calls with other people in them</h2>
        <p>You decide which calls to upload. Make sure you are allowed to record them and to share them with the services above; in many places callers must be told.</p>
        <h2>Contact</h2>
        <p>Questions or requests: <Contact />. Please do not post private information in public.</p>
      </div>
    </PageChrome>
  );
}

export function Terms() {
  return (
    <PageChrome title="Terms" tagline="The rules for using CallAutopsy. Last updated 22 December 2026.">
      <div className="pc-panel bt-text">
        <h2 style={{ marginTop: 0 }}>Using it</h2>
        <ul>
          <li>Upload only recordings you have the right to record, share and analyse.</li>
          <li>Do not upload medical records, payment card recordings or other data that the law gives special protection.</li>
          <li>Do not try to break in, overload the service, or get around its limits.</li>
          <li>Keep your password and API keys to yourself. You are responsible for what is done with them.</li>
        </ul>
        <h2>Your content</h2>
        <p>Your recordings, facts and reports stay yours. You allow us to store and process them only to run the service, as described in <Link to="/privacy">Privacy</Link>.</p>
        <h2>What to expect</h2>
        <p>Reports are partly written by AI and can be wrong or miss things. Listen to the call before you act on one, and do not use them as the only basis for a decision about a person.</p>
        <p>The service is free and offered as it is, without a guarantee that it is always available or free of errors. As far as the law allows, we are not liable for losses from using it. Keep your own copies of recordings you need.</p>
        <h2>Ending</h2>
        <p>You can delete your account at any time. We may suspend accounts that break these rules, and may change or stop the service.</p>
        <h2>Contact</h2>
        <p><Contact /></p>
      </div>
    </PageChrome>
  );
}
