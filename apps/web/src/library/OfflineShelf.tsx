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
  const label = complete ? '全套已保存' : unsupported ? '当前无法离线保存'
    : held ? '暂缓保存'
    : state === 'paused' ? '已暂停保存' : state === 'quota' ? '设备空间不足'
    : waiting ? '等待网络连接' : state === 'error' ? '有些内容没存好'
    : saving ? '正在保存绘本' : '正在检查书架';
  const tip = complete ? '插图、英文点读、配乐和游戏都已保存。现在断开网络，也能读完整套绘本。'
    : held ? '已存好的绘本仍可离线阅读。更新后可以继续保存其他绘本。'
    : unsupported ? '请在支持离线存储的浏览器中，通过 HTTPS 或本机地址打开。'
    : state === 'quota' ? '请腾出一些设备空间，再继续保存。已存好的绘本仍可阅读。'
    : state === 'paused' && data.local ? '本机书架已连接，可以直接阅读，也可以继续保存。'
    : state === 'paused' ? '已存好的绘本可以离线阅读。联网时也可以直接打开其他绘本。'
    : waiting ? '已存好的绘本可以继续读。联网后会接着保存。'
    : state === 'error' ? '请检查网络和浏览器存储权限，再试一次。已存好的内容会保留。'
    : '请保持书架打开，可以边读边保存。中途离开，下次打开会继续。';
  const Icon = complete ? CircleCheck : waiting || state === 'error' || state === 'quota' ? CloudOff : CloudDownload;
  const percent = complete ? 100 : total ? Math.min(99, Math.floor(100 * loaded / total)) : 0;
  const count = available.length + ' / ' + catalog.length + ' 本';
  const closable = () => panel.current?.close();
  const canRetry = ['error', 'waiting', 'quota', 'paused'].includes(state) && reachable && !held;
  const ios = apple();
  return <>
    <button className="offline-button" type="button" data-state={state} data-count={available.length}
      aria-label={'离线阅读与安装，' + label + '，' + count} title={label + ' · ' + count}
      aria-expanded={opened} aria-haspopup="dialog" onClick={() => { setOpened(true); setNotice('') }}>
      <Icon size={20} aria-hidden="true" />离线
      {!complete && !unsupported && <span aria-hidden="true" className="saving-meter">
        <i style={{ width: percent + '%' }} />
      </span>}
    </button>
    {opened && createPortal(
      <dialog ref={panel} aria-labelledby="offline-title" className="offline-dialog"
        onClose={() => setOpened(false)} onClick={(e) => { if (e.target === panel.current) closable() }}>
        <div className="offline-content">
          <div className="offline-heading">
            <h2 id="offline-title">离线阅读</h2>
            <button type="button" className="offline-close" aria-label="关闭离线设置" onClick={closable}><X size={21} /></button>
          </div>
          <div className="saving-box">
            <div className="saving-title">
              <img alt="" src="/library/fox.webp" width="56" height="56" />
              <div>
                <h3 role="status">{label}</h3>
                <p>{unsupported ? '仍可在线阅读' : count + (total ? '　' + mb(loaded) + ' / ' + mb(total) + ' MB' : '')}</p>
              </div>
            </div>
            {!unsupported && <progress aria-label="绘本保存进度" value={percent} max="100" />}
            <p>{tip}</p>
            {saving && <button className="offline-control" onClick={() => saveOffline(false)}>
              <Pause size={16} />暂停保存
            </button>}
            {canRetry && <button className="offline-control" onClick={() => saveOffline(true)}>
              <Play size={16} />{state === 'paused' ? '继续保存' : '重新尝试'}
            </button>}
            {complete && <div className="edition-check">
              <span>{online ? '已联网' : '离线中'}</span>
              {online && !held && <button disabled={refreshing} type="button" onClick={async () => {
                setNotice('');
                const checked = await checkUpdate();
                if (checked) setNotice(checked);
              }}><RefreshCw size={15} />{refreshing ? '正在检查' : '检查更新'}</button>}
            </div>}
            {(held || updateFailed || notice) && <p role="status">{update
              ? '新版已备好。关闭所有小狐绘本窗口，下次打开即可使用。'
              : data.preparing ? '正在准备新版，当前绘本可以继续阅读。'
              : updateFailed ? '新版尚未存好，仍可阅读当前版本。请稍后再检查更新。' : notice}</p>}
          </div>
          {!complete && !!available.length && <details className="saved-books">
            <summary>可离线阅读的 {available.length} 本</summary>
            <div>{catalog.filter((b) => available.includes(b.slug)).map((b) =>
              <button type="button" key={b.slug} onClick={() => { closable(); openBook(b.slug) }}>
                <Check size={16} />{b.title}
              </button>)}</div>
          </details>}
          {!unsupported && <section className="install-box">
            <h3>{installed ? <Check size={18} /> : ios ? <Share size={18} /> : <Download size={18} />}
              {installed ? '已在主屏幕打开' : '添加到主屏幕'}</h3>
            {installed ? <p>收藏和阅读进度保存在这台设备上。</p> : <>
              <p>{prompt ? '安装后，点小狐图标就能回到书架。'
                : ios ? '在 Safari 里轻点“分享”，选择“添加到主屏幕”。从主屏幕首次打开时，请联网确认保存进度。'
                : '打开浏览器菜单，选择“安装小狐绘本馆”或“添加到主屏幕”。如果菜单里没有此项，也能用浏览器离线阅读。'}</p>
              {prompt && <button type="button" className="install-action" onClick={() => void install()}>
                <Download size={18} />安装小狐绘本
              </button>}
            </>}
          </section>}
          {!unsupported && <p className="offline-note">仅保存在当前设备。清除网站数据会移除绘本和阅读记录。</p>}
        </div>
      </dialog>, document.body)}
  </>;
}
