import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  Check, CircleCheck, CloudDownload, CloudOff, Download, Pause, Play, RefreshCw, Share, X,
} from 'lucide-react';
import { checkUpdate, install, reviewOffline, saveOffline, snapshot, subscribe } from './offline.ts';
import type { Volume } from './library.ts';

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);
const apple = () => /iP(ad|hone|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function OfflineShelf({ catalog, openBook }: { catalog: Volume[]; openBook: (id: string) => void }) {
  const data = useSyncExternalStore(subscribe, snapshot);
  const { state, online, installed, available, loaded, total, update, updateFailed, prompt, refreshing } = data;
  const [opened, setOpened] = useState(false);
  const panel = useRef<HTMLDialogElement>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (opened) {
      panel.current?.showModal();
      reviewOffline();
    }
  }, [opened]);

  const complete = state === 'ready';
  const unsupported = state === 'unsupported';
  const held = data.preparing || update;
  const reachable = online || data.local;
  const saving = state === 'saving' && reachable && !held;
  const waiting = !reachable || state === 'waiting';
  const label = complete ? 'All books saved' : unsupported ? 'Offline reading unavailable'
    : held ? 'Saving on hold'
    : state === 'paused' ? 'Saving paused' : state === 'quota' ? 'Not enough storage'
    : waiting ? 'Waiting for a connection' : state === 'error' ? 'Download interrupted'
    : saving ? 'Saving books' : 'Checking your library';
  const tip = complete ? 'All books, pictures, audio and activities are ready to enjoy offline.'
    : held ? 'Your saved books are still available offline. You can save more after the update.'
    : unsupported ? 'To save books, open the library over HTTPS or localhost in a browser with offline storage.'
    : state === 'quota' ? 'Free up some space on this device to continue. You can still read your saved books.'
    : state === 'paused' && data.local ? 'Your local library is connected. Read now or resume saving books.'
    : state === 'paused' ? 'Saved books work offline. You can read the rest when connected.'
    : waiting ? 'Keep reading your saved books. Downloads will resume when you reconnect.'
    : state === 'error' ? 'Check your connection and browser storage permissions, then try again. Your saved books are safe.'
    : 'Read while the library saves your books. If you leave, downloads resume on your next visit.';
  const Icon = complete ? CircleCheck : waiting || state === 'error' || state === 'quota' ? CloudOff : CloudDownload;
  const percent = complete ? 100 : total ? Math.min(99, Math.floor(100 * loaded / total)) : 0;
  const count = available.length + ' of ' + catalog.length + ' books';
  const closable = () => panel.current?.close();
  const canRetry = ['error', 'waiting', 'quota', 'paused'].includes(state) && reachable && !held;
  const ios = apple();
  return <>
    <button className="offline-button" type="button" data-state={state} data-count={available.length}
      aria-label={'Offline reading and installation. ' + label + ', ' + count} title={label + ' · ' + count}
      aria-expanded={opened} aria-haspopup="dialog" onClick={() => { setOpened(true); setNotice('') }}>
      <Icon size={20} aria-hidden="true" /><span>Offline</span>
      {!complete && !unsupported && <span aria-hidden="true" className="saving-meter">
        <i style={{ width: percent + '%' }} />
      </span>}
    </button>
    {opened && createPortal(
      <dialog ref={panel} aria-labelledby="offline-title" className="offline-dialog"
        onClose={() => setOpened(false)} onClick={(e) => { if (e.target === panel.current) closable() }}>
        <div className="offline-content">
          <div className="offline-heading">
            <h2 id="offline-title">Offline reading</h2>
            <button type="button" className="offline-close" aria-label="Close offline settings" onClick={closable}><X size={21} /></button>
          </div>
          <div className="saving-box">
            <div className="saving-title">
              <img alt="" src="/library/fox.webp" width="56" height="56" />
              <div>
                <h3 role="status">{label}</h3>
                <p>{unsupported ? 'You can still read online' : count + (total ? ' · ' + mb(loaded) + ' / ' + mb(total) + ' MB' : '')}</p>
              </div>
            </div>
            {!unsupported && <progress aria-label="Download progress" value={percent} max="100" />}
            <p>{tip}</p>
            {saving && <button className="offline-control" onClick={() => saveOffline(false)}>
              <Pause size={16} />Pause saving
            </button>}
            {canRetry && <button className="offline-control" onClick={() => saveOffline(true)}>
              <Play size={16} />{state === 'paused' ? 'Resume saving' : 'Try again'}
            </button>}
            {complete && <div className="edition-check">
              <span>{online ? 'Online' : 'Offline'}</span>
              {online && !held && <button disabled={refreshing} type="button" onClick={async () => {
                setNotice('');
                const checked = await checkUpdate();
                if (checked) setNotice(checked);
              }}><RefreshCw size={15} />{refreshing ? 'Checking' : 'Check for updates'}</button>}
            </div>}
            {(held || updateFailed || notice) && <p role="status">{update
              ? 'An update is ready. Close all Little Fox Library windows, then reopen the library.'
              : data.preparing ? 'An update is downloading. You can keep reading.'
              : updateFailed ? 'The update could not be saved. Keep reading this version and check again later.' : notice}</p>}
          </div>
          {!complete && !!available.length && <details className="saved-books">
            <summary>{available.length} {available.length === 1 ? 'book' : 'books'} available offline</summary>
            <div>{catalog.filter((b) => available.includes(b.slug)).map((b) =>
              <button type="button" key={b.slug} onClick={() => { closable(); openBook(b.slug) }}>
                <Check size={16} />{b.title}
              </button>)}</div>
          </details>}
          {!unsupported && <section className="install-box">
            <h3>{installed ? <Check size={18} /> : ios ? <Share size={18} /> : <Download size={18} />}
              {installed ? 'Opened from Home Screen' : 'Add to Home Screen'}</h3>
            {installed ? <p>Your favorites and reading progress are saved on this device.</p> : <>
              <p>{prompt ? 'Once installed, tap the fox icon to return to your library.'
                : ios ? 'In Safari, tap Share, then Add to Home Screen. Open the app while online to check your downloads.'
                : 'Choose Install or Add to Home Screen in your browser menu. You can also read offline in this browser.'}</p>
              {prompt && <button type="button" className="install-action" onClick={() => void install()}>
                <Download size={18} />Install Little Fox Library
              </button>}
            </>}
          </section>}
          {!unsupported && <p className="offline-note">Books and reading history are saved on this device only. Clearing site data removes them.</p>}
        </div>
      </dialog>, document.body)}
  </>;
}
