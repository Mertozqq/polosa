import { Banner } from './shell.js'
import type { Workspace } from '../workspace-api.js'

type AccountProps = {
  email: string
  workspace?: Workspace
  signingOut: boolean
  onLogout: () => void
  onChannels: () => void
  onSubscription: () => void
}

export function Account({email, workspace, signingOut, onLogout, onChannels, onSubscription}: AccountProps) {
  return <>
    <Banner title="Личный кабинет"/>
    <div className="account-grid">
      <section className="card" aria-labelledby="profile-title">
        <div className="section-heading">
          <span className="avatar" aria-hidden="true">{email.charAt(0).toUpperCase()}</span>
          <h2 id="profile-title">Профиль</h2>
        </div>
        <dl className="profile-details">
          <div><dt>Электронная почта</dt><dd>{email}</dd></div>
          <div><dt>Текущий план</dt><dd>Старт</dd></div>
        </dl>
        <div className="actions">
          <button type="button" onClick={onSubscription}>Управление подпиской</button>
          <button type="button" className="danger" disabled={signingOut} onClick={onLogout}>
            {signingOut ? 'Выходим…' : 'Выйти из аккаунта'}
          </button>
        </div>
      </section>
      <section className="card" aria-labelledby="account-workspace-title">
        <h2 id="account-workspace-title">Рабочее пространство</h2>
        {workspace && <dl className="profile-details">
          <div><dt>Таблицы</dt><dd>{workspace.tables.length}</dd></div>
          <div><dt>Материалы</dt><dd>{workspace.items.length}</dd></div>
          <div><dt>Каналы</dt><dd>{workspace.channels.length}</dd></div>
        </dl>}
        <button type="button" onClick={onChannels}>Открыть каналы</button>
      </section>
    </div>
  </>
}
