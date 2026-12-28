import { useState,type FormEvent } from 'react'
import { addTable,date,states,type Metrics,type Publication,type Workspace } from '../workspace-api.js'
import { Banner,Modal,Note } from './shell.js'
import { DeliveryList } from './deliveries.js'
type Props={data:Workspace;boardId:string;onBoard:(id:string)=>void;onEdit:(item?:Publication)=>void;refresh:()=>Promise<void>}
const stats=(value:string|null)=>value===null?'—':Number(value).toLocaleString('ru-RU')
function metricHint(metrics:Metrics){
  if(metrics.state==='key_required')return 'Требуется ключ YouTube'
  if(metrics.state==='error')return 'Ошибка получения данных'
  return metrics.source??'Нет данных'
}
export function Plan({data,boardId,onBoard,onEdit,refresh}:Props){
  const [query,setQuery]=useState('')
  const [filter,setFilter]=useState('')
  const [adding,setAdding]=useState(false)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const rows=data.items.filter(item=>item.tableId===boardId)
  const visible=rows.filter(item=>(!filter||filter===item.state)&&(item.title+' '+item.text).toLowerCase().includes(query.trim().toLowerCase()))
  async function createBoard(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError('');setBusy(true)
    try{
      const name=String(new FormData(e.currentTarget).get('name')).trim()
      await addTable(name);await refresh();setAdding(false)
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <><Banner title="Контент-план" cta={<button className="primary" onClick={()=>onEdit()}>＋ Новый материал</button>}>Черновики, видео и запланированные публикации.</Banner>
    <section className="stats" aria-label="Сводка">
      {[['Материалы',rows.length],['В очереди',rows.filter(x=>x.state==='scheduled').length],['Опубликовано',rows.filter(x=>x.state==='published').length],['С видео',rows.filter(x=>x.fileName||x.videoUrl).length]].map(([label,count])=><div className="card stat" key={label}><span>{label}</span><strong>{count}</strong></div>)}
    </section>
    <section className="card table-card">
      <div className="table-top"><div className="tabs" aria-label="Таблицы">{data.tables.map(t=><button key={t.id} aria-pressed={boardId===t.id} onClick={()=>onBoard(t.id)}>{t.name}</button>)}
      <button className="plain" onClick={()=>setAdding(true)}>＋ Таблица</button></div>
      <div className="actions"><input aria-label="Поиск материалов" placeholder="Поиск материалов" value={query} onChange={e=>setQuery(e.target.value)}/>
      <select aria-label="Статус" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Все статусы</option>{Object.entries(states).filter(([k])=>k!=='deleted').map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></div></div>
      <div className="table-scroll"><table><thead><tr>{['Материал и видео','Каналы','Статус','Дата выхода','Просмотры','Лайки','Комментарии',''].map((x,i)=><th key={i} scope="col">{x}</th>)}</tr></thead>
      <tbody>{visible.map(item=><tr key={item.id}><td><strong>{item.title}</strong>
      {item.fileName&&<small title={item.fileName}>{item.fileName}</small>}{item.videoUrl&&<a href={item.videoUrl} target="_blank" rel="noreferrer">Видео по ссылке ↗</a>}
      </td><td><DeliveryList rows={item.deliveries} channels={data.channels}/></td>
      <td><span className={'pill s-'+item.state}>{states[item.state]}</span></td>
      <td>{date(item.publishedAt??item.scheduledAt)}</td>
      <td title={item.metrics.checkedAt?'Обновлено '+date(item.metrics.checkedAt):'Статистика недоступна'}>{stats(item.metrics.views)}{(item.videoUrl||item.fileName)&&<small>{metricHint(item.metrics)}</small>}</td>
      <td>{stats(item.metrics.likes)}</td><td>{stats(item.metrics.comments)}</td>
      <td><button className="plain" onClick={()=>onEdit(item)} aria-label={'Открыть '+item.title}>Открыть ↗</button></td></tr>)}</tbody></table></div>
      {!visible.length&&<div className="table-empty"><strong>{rows.length?'Материалы не найдены':'В таблице пока пусто'}</strong><p>{rows.length?'Измените запрос или фильтр.':'Добавьте текст, видео или ссылку.'}</p></div>}
    </section>
    {adding&&<Modal title="Новая таблица" onClose={()=>{if(!busy)setAdding(false)}}><form onSubmit={createBoard}><label>Название<input autoFocus required name="name" maxLength={60}/></label>
      {error&&<Note error>{error}</Note>}<button className="primary" disabled={busy}>Создать таблицу</button></form></Modal>}
  </>
}
export function Queue({data,onEdit}:{data:Workspace;onEdit:(item:Publication)=>void}){
  const upcoming=data.items.filter(x=>['scheduled','sending','failed','uncertain','partial'].includes(x.state)).sort((a,b)=>(a.scheduledAt??'').localeCompare(b.scheduledAt??''))
  return <><Banner title="Календарь">Ближайшие публикации и материалы, требующие внимания.</Banner>
    <section className="card"><h2>График выхода</h2>
    {upcoming.map(x=><div className="channel-row" key={x.id}><div><small>{date(x.scheduledAt)}</small><strong>{x.title}</strong></div><span className={'pill s-'+x.state}>{states[x.state]}</span><button className="plain" onClick={()=>onEdit(x)}>Открыть ↗</button></div>)}
    {!upcoming.length&&<Note>Запланированных материалов пока нет.</Note>}</section></>
}

