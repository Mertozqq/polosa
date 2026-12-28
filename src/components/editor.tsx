import { useEffect,useRef,useState,type FormEvent } from 'react'
import { action,date,save,states,upload,type Delivery,type PostInput,type Publication,type Workspace } from '../workspace-api.js'
import { ChannelPicker,DeliveryList,channelName } from './deliveries.js'
import { Modal,Note } from './shell.js'

function localInput(iso:string|null|undefined){
  if(!iso)return ''
  const value=new Date(iso)
  return new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
const limits=20*1024*1024
export function Editor({item,boardId,data,onClose,refresh}:{item?:Publication;boardId:string;data:Workspace;onClose:()=>void;refresh:()=>Promise<void>}){
  const [saved,setSaved]=useState(item)
  const [form,setForm]=useState<PostInput>({title:item?.title??'',text:item?.text??'',videoUrl:item?.videoUrl??'',tableId:item?.tableId??boardId,channelIds:item?.channelIds??[]})
  const [editing,setEditing]=useState<Delivery>()
  const [postText,setPostText]=useState('')
  const [when,setWhen]=useState(localInput(item?.scheduledAt))
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const file=useRef<HTMLInputElement>(null)
  const history=saved?.deliveries.some(row=>row.publishedAt||row.state==='uncertain')
  const mutable=!saved||(['draft','scheduled','failed'].includes(saved.state)&&!history)
  const ready=Boolean(saved&&!['scheduled','sending','changing'].includes(saved.state))
  const contentChanged=saved&& (form.title!==saved.title||form.text!==saved.text||(form.videoUrl||null)!==saved.videoUrl||form.tableId!==saved.tableId||
    form.channelIds.join()!==saved.channelIds.join())
  const latest=saved&&data.items.find(row=>row.id===saved.id)
  useEffect(()=>{
    if(busy||editing||contentChanged||file.current?.files?.length||!latest||!saved||latest.revision<=saved.revision)return
    setSaved(latest)
    setForm({title:latest.title,text:latest.text,videoUrl:latest.videoUrl,tableId:latest.tableId,channelIds:latest.channelIds})
    setWhen(localInput(latest.scheduledAt))
  },[latest,saved,busy,contentChanged,editing])
  function update<T extends keyof PostInput>(field:T,value:PostInput[T]){
    setForm(current=>({...current,[field]:value}))
  }
  async function execute(run:()=>Promise<void>){
    setBusy(true);setError('');setMessage('')
    try{await run();await refresh()}catch(e){setError((e as Error).message);await refresh().catch(()=>{})}finally{setBusy(false)}
  }
  async function persist(){
    let current=saved
    const selected=file.current?.files?.[0]
    if(selected&&(!selected.name.toLowerCase().endsWith('.mp4')||selected.size>limits))throw Error('Выберите MP4 размером до 20 МБ')
    if(!current||contentChanged){
      current=await save({...form,videoUrl:form.videoUrl||null},current)
      setSaved(current)
    }
    if(selected){
      current=await upload(current.id,selected)
      setSaved(current)
      if(file.current)file.current.value=''
    }
    return current
  }
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const mode=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    void execute(async()=>{
      if(editing&&saved){
        const updated=await action('editPublished',saved,postText,editing.channelId)
        setSaved(updated)
        update('text',updated.text)
        const problem=updated.deliveries.find(row=>row.channelId===editing.channelId)?.problem
        setEditing(undefined)
        if(problem)throw Error(problem)
        setMessage('Пост обновлён')
        return
      }
      if(!mutable)return
      if(mode==='schedule'&&!when)throw Error('Выберите дату и время публикации')
      if(mode&&mode!=='draft'&&!form.channelIds.length)throw Error('Выберите каналы для публикации')
      const current=await persist()
      if(mode==='schedule'||mode==='now'){
        setSaved(await action('schedule',current,mode==='schedule'?new Date(when).toISOString():undefined))
        setMessage(mode==='schedule'?'Материал добавлен в календарь':'Материал отправлен в очередь')
      }else setMessage('Черновик сохранён')
    })
  }
  function close(){
    if(!busy && (!(contentChanged||editing&&postText!==editing.text||(!saved&&(form.title||form.text||form.videoUrl||form.channelIds.length))||file.current?.files?.length)||window.confirm('Закрыть без сохранения изменений?')))onClose()
  }
  function remove(row?:Delivery){
    if(!saved||!window.confirm(row?`Удалить пост: ${channelName(data.channels.find(channel=>channel.id===row.channelId))}?`:'Удалить материал из таблицы?'))return
    void execute(async()=>{
      const result=await action('remove',saved,undefined,row?.channelId)
      setSaved(result)
      update('channelIds',result.channelIds)
      if(row){
        const problem=result.deliveries.find(delivery=>delivery.channelId===row.channelId)?.problem
        if(problem)throw Error(problem)
      }
      if(result.state==='deleted')onClose()
      else setMessage('Пост удалён')
    })
  }
  return <Modal title={item?'Материал':'Новый материал'} onClose={close}>
    {saved&&<div className="actions editor-state"><span className={'pill s-'+saved.state}>{states[saved.state]}</span>{saved.scheduledAt&&<span>{date(saved.scheduledAt)}</span>}</div>}
    <form onSubmit={submit}><fieldset disabled={busy}><div className="form-grid"><label>Название<input value={form.title} onChange={e=>update('title',e.target.value)} required maxLength={140} disabled={!mutable}/></label>
    <div><label htmlFor="post-table">Таблица</label><select id="post-table" value={form.tableId} onChange={e=>update('tableId',e.target.value)} disabled={!mutable}>{data.tables.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
    {mutable&&<label>Время выхода<input type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/></label>}</div>
    {mutable&&<small>Часовой пояс браузера · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>}
    {mutable&&<ChannelPicker channels={data.channels} selected={form.channelIds} onChange={ids=>update('channelIds',ids)}/>}
    <label htmlFor="post-text">Текст публикации</label>
    <textarea id="post-text" value={form.text} onChange={e=>update('text',e.target.value)} maxLength={4096} disabled={!mutable}/>
    <div className="form-grid"><label>Ссылка на видео<input type="url" placeholder="https://…" value={form.videoUrl??''} onChange={e=>update('videoUrl',e.target.value)} disabled={!mutable}/></label>
    {mutable&&<label>Файл MP4 до 20 МБ<input type="file" accept=".mp4,video/mp4" ref={file}/></label>}</div>
    {saved?.fileName&&<small>Загружено · {saved.fileName} · {((saved.fileSize??0)/1024/1024).toFixed(1)} МБ</small>}
    <div className="actions editor-actions">
    {mutable&&<><button className="primary" value="draft">Сохранить черновик</button><button value="schedule">Запланировать</button><button value="now">Опубликовать сейчас</button></>}
    {saved&&ready&&!mutable&&saved.deliveries.some(row=>row.state==='failed')&&<button type="button" onClick={()=>void execute(async()=>{
      setSaved(await action('schedule',saved));setMessage('Неотправленные посты возвращены в очередь')
    })}>Повторить для каналов с ошибкой</button>}
    {saved?.state==='scheduled'&&<button type="button" onClick={()=>void execute(async()=>{setSaved(await action('cancel',saved));setMessage('Публикация снята с расписания')})}>Снять с расписания</button>}
    {saved?.videoUrl&&<button type="button" onClick={()=>void execute(async()=>{const next=await action('metrics',saved);setSaved(next);setMessage(next.metrics.state==='available'?'Метрики обновлены':next.metrics.state==='key_required'?'Для YouTube нужен ключ Data API':'Источник не предоставил метрики')})}>Обновить метрики</button>}
    {saved&&mutable&&<button type="button" className="danger" onClick={()=>remove()}>Удалить</button>}
    </div>
    {saved?.deliveries.length&&(!mutable||saved.state!=='draft')?<section className="delivery-results"><h3>Отправка по каналам</h3>
      <DeliveryList rows={saved.deliveries} channels={data.channels}
        onEdit={ready&&!editing?row=>{setEditing(row);setPostText(row.text)}:undefined} onRemove={ready&&!editing?remove:undefined}/>
    </section>:null}
    {editing&&<section className="delivery-results">
      <label htmlFor="delivery-text">Текст поста · {channelName(data.channels.find(channel=>channel.id===editing.channelId))}</label>
      <textarea id="delivery-text" maxLength={4096} value={postText} onChange={e=>setPostText(e.target.value)}/>
      <div className="actions"><button className="primary">Обновить пост</button><button type="button" onClick={()=>setEditing(undefined)}>Отмена</button></div>
    </section>}
    </fieldset></form>
    {error&&<Note error>{error}</Note>}{message&&<Note>{message}</Note>}
  </Modal>
}

