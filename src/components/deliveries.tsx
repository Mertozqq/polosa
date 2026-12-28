import { date,platformLabels,states,type Channel,type Delivery } from '../workspace-api.js'

export function channelName(channel:Channel|undefined){
  if(!channel)return 'Канал недоступен'
  return channel.demo?channel.title:platformLabels[channel.platform]+' · '+channel.title
}

export function ChannelPicker({channels,selected,onChange}:{channels:Channel[];selected:string[];onChange:(ids:string[])=>void}){
  return <section className="destination-picker" aria-label="Каналы публикации">
    <h3>Каналы публикации {selected.length>0&&<span className="pill">{selected.length}</span>}</h3>
    {channels.length>1&&<div className="actions">
      <button type="button" className="plain" disabled={channels.every(channel=>selected.includes(channel.id))}
        onClick={()=>onChange(channels.map(channel=>channel.id))}>Выбрать все каналы</button>
      {selected.length>0&&<button type="button" className="plain" onClick={()=>onChange([])}>Снять выбор</button>}
    </div>}
    {channels.length?<div className="destination-options">{channels.map(channel=><label key={channel.id} className="destination-option">
      <input type="checkbox" checked={selected.includes(channel.id)} onChange={event=>onChange(event.target.checked?
        [...selected,channel.id]:selected.filter(id=>id!==channel.id))}/>
      {channelName(channel)}
    </label>)}</div>:<small>Сначала подключите канал в разделе «Каналы».</small>}
  </section>
}

export function DeliveryList({rows,channels,onEdit,onRemove}:{rows:Delivery[];channels:Channel[];
  onEdit?:(row:Delivery)=>void;onRemove?:(row:Delivery)=>void}){
  if(!rows.length)return <span>—</span>
  return <ul className="delivery-list">{rows.map(row=>{
    const name=channelName(channels.find(channel=>channel.id===row.channelId))
    return <li key={row.channelId}><strong>{name}</strong> <span className={'pill s-'+row.state}>{states[row.state]}</span>
      {row.remoteUrl&&<a href={row.remoteUrl} target="_blank" rel="noreferrer">Открыть пост ↗</a>}
      {row.publishedAt&&<small>{date(row.publishedAt)}</small>}
      {row.problem&&<small className="warning">{row.problem}</small>}
      {row.state==='published'&&onEdit&&onRemove&&<div className="actions">
        <button type="button" className="plain" aria-label={'Изменить пост: '+name} onClick={()=>onEdit(row)}>Изменить текст</button>
        <button type="button" className="danger" aria-label={'Удалить пост: '+name} onClick={()=>onRemove(row)}>Удалить пост</button>
      </div>}
    </li>
  })}</ul>
}

