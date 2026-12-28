import { useState,type FormEvent } from 'react'
import { connect,platformLabels,type Channel,type Platform } from '../workspace-api.js'
import { Banner,Note } from './shell.js'
const setup:Record<Platform,{help:string;target:string;placeholder:string;token:string}>={
  telegram:{help:'Создайте бота через BotFather и назначьте его администратором канала с правами публикации, редактирования и удаления.',target:'Канал',placeholder:'@my_channel',token:'Токен бота'},
  max:{help:'Создайте бота в «MAX для бизнеса» и добавьте его в канал как администратора с правами публикации, редактирования и удаления.',target:'ID канала MAX',placeholder:'-123456789',token:'Токен бота MAX'},
  vk:{help:'Используйте пользовательский токен приложения с доступом к стене и видео. У пользователя должна быть роль редактора или администратора сообщества.',target:'Сообщество ВКонтакте',placeholder:'club123456',token:'Пользовательский токен ВКонтакте'}
}
export function Channels({items,demo,refresh}:{items:Channel[];demo:boolean;refresh:()=>Promise<void>}){
  const [platform,setPlatform]=useState<Platform>('telegram')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  async function add(e?:FormEvent<HTMLFormElement>){
    e?.preventDefault()
    const form=e?.currentTarget
    const data=form?new FormData(form):null
    setBusy(true);setError('');setMessage('')
    try{
      await connect(String(data?.get('channel')??''),String(data?.get('token')??''),!form,platform)
      form?.reset()
      await refresh();setMessage('Канал подключён')
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  const current=setup[platform]
  return <><Banner title="Каналы">Подключайте Telegram, MAX и сообщества ВКонтакте.</Banner>
    <section className="card channel-form"><div className="section-heading"><div className="icon-circle">↗</div><h2>Подключение площадки</h2></div>
      <div className="actions" aria-label="Площадка">{(Object.keys(platformLabels) as Platform[]).map(key=><button type="button" key={key} className={platform===key?'primary':''} aria-pressed={platform===key} disabled={busy} onClick={()=>{setPlatform(key);setError('');setMessage('')}}>{platformLabels[key]}</button>)}</div>
      <p>{current.help}</p>
      <form key={platform} onSubmit={e=>void add(e)}><label>{current.target}<input name="channel" placeholder={current.placeholder} required maxLength={100}/></label>
      <label>{current.token}<input name="token" type="password" required autoComplete="off" maxLength={1024}/></label>
      <div className="actions"><button className="primary" disabled={busy}>Подключить канал</button>
      {demo&&<button type="button" disabled={busy} onClick={()=>void add()}>Добавить демо-канал</button>}</div></form>
      {error&&<Note error>{error}</Note>}{message&&<Note>{message}</Note>}
    </section>
    <section className="card"><h2>Подключённые каналы</h2>
    {items.length?items.map(channel=><div className="channel-row" key={channel.id}><strong>{channel.title}</strong><span className="pill">{channel.demo?'Демо':platformLabels[channel.platform]+(channel.username?' · @'+channel.username:'')}</span></div>):<p>Подключённых каналов пока нет.</p>}</section>
  </>
}
export function Subscription(){
  const [interest,setInterest]=useState(false)
  return <><Banner title="Подписка">Возможности для авторов, которые ведут несколько каналов.</Banner>
    <div className="price-grid"><section className="card"><span className="pill">Текущий план</span><h2>Старт</h2><p>Таблицы, видео, планирование и подключение площадок.</p></section>
    <section className="card plan-pro"><span className="pill">Готовится</span><h2 lang="en">Polosa Pro</h2><p>Командные роли, больше площадок и история метрик.</p>
    <button className="primary" disabled={interest} onClick={()=>setInterest(true)}>{interest?'Интерес отмечен':'Мне интересно'}</button>
    {interest&&<Note>Это демонстрационный экран подписки. Оплата не требуется.</Note>}</section></div>
  </>
}

