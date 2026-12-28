import { fail } from '../common.js'
import { unseal } from '../integrations/credentials.js'
import { destination,providers } from '../integrations/index.js'
import { ProviderFailure } from '../integrations/provider.js'
import { activeDeliveries,deliveryState,type Delivery } from '../models/deliveries.js'
import { itemDeliveries,type Channel,type Item,type workspaceModel } from '../models/workspace.js'
type Model=Awaited<ReturnType<typeof workspaceModel>>

function valid(item:Item,target:Channel){
  const text=[item.text,item.videoUrl].filter(Boolean).join('\n\n')
  if(!text&&!item.fileId)fail('Добавьте текст, ссылку или видео')
  const limit=providers[target.platform??'telegram'].textLimit(Boolean(item.fileId))
  if(text.length>limit)fail(`${target.title}: текст со ссылкой превышает лимит площадки (${limit} символов)`)
  return text
}

function replace(rows:Delivery[],next:Delivery){
  return rows.map(row=>row.channelId===next.channelId?next:row)
}

function summary(rows:Delivery[]):Partial<Item>{
  const live=rows.find(row=>row.state==='published')
  return {deliveries:rows,state:deliveryState(rows),publishedAt:live?.publishedAt??null,
    remoteUrl:live?.remoteUrl??null,problem:rows.find(row=>row.problem)?.problem??null}
}

export function publication(model:Model){
  async function send(item:Item,row:Delivery,media?:Buffer):Promise<Delivery>{
    try {
      const target=await model.channel(item.owner,row.channelId)
      const payload=valid(item,target)
      const receipt=target.demo?{id:String(Date.now()),url:null,attachment:undefined}:
        await providers[target.platform??'telegram'].publish(unseal(target.secret),destination(target),payload,media,item.title)
      return {...row,state:'published',remoteId:receipt.id,remoteUrl:receipt.url,remoteAttachment:receipt.attachment??null,
        publishedAt:new Date(),text:item.text,problem:null}
    }catch(e){
      return {...row,state:e instanceof ProviderFailure&&e.uncertain?'uncertain':'failed',problem:(e as Error).message}
    }
  }
  return {
    async enqueue(item:Item,when:Date){
      if(!['draft','scheduled','failed','partial'].includes(item.state))fail('Этот материал нельзя поставить в очередь')
      const rows=itemDeliveries(item)
      const pending=rows.filter(row=>['draft','scheduled','failed'].includes(row.state))
      if(!pending.length)fail('Выберите подключённые каналы или материал с ошибкой отправки')
      for(const row of pending){
        const target=await model.channel(item.owner,row.channelId)
        valid(item,target)
      }
      const deliveries=rows.map(row=>pending.includes(row)?{...row,state:'scheduled' as const}:row)
      return model.change(item,{...summary(deliveries),state:'scheduled',scheduledAt:when,problem:null})
    },
    async cancel(item:Item){
      if(item.state!=='scheduled')fail('Материал уже вышел из очереди')
      const rows=itemDeliveries(item).map(row=>row.state==='scheduled'?
        {...row,state:row.problem?'failed' as const:'draft' as const}:row)
      return model.change(item,{...summary(rows),scheduledAt:null})
    },
    async deliver(item:Item){
      let current=item
      let rows=itemDeliveries(item)
      if(!item.deliveries)rows=rows.map(row=>({...row,state:'scheduled'}))
      const pending=rows.filter(row=>row.state==='scheduled')
      let media:Buffer|undefined
      let mediaProblem:string|null=null
      try {if(item.fileId)media=await model.readFile(item.fileId)}
      catch {mediaProblem='Не удалось прочитать загруженное видео'}
      for(const row of pending){
        rows=replace(rows,{...row,state:'sending',problem:null})
        current=await model.change(current,{deliveries:rows})
        const next=mediaProblem?{...row,state:'failed' as const,problem:mediaProblem}:await send(item,row,media)
        rows=replace(rows,next)
        const patch=summary(rows)
        current=await model.change(current,{...patch,state:patch.state==='scheduled'?'sending':patch.state})
      }
      if(!pending.length)await model.change(current,{...summary(rows),state:rows.length?deliveryState(rows):'failed',
        problem:rows.length?summary(rows).problem:'Публикация не содержит каналов'})
    },
    async alter(item:Item,text:string,remove:boolean,channelId?:string){
      if(['scheduled','sending','changing'].includes(item.state))fail('Дождитесь завершения отправки')
      const rows=itemDeliveries(item)
      const live=activeDeliveries(rows).filter(row=>row.state==='published')
      if(!channelId&&live.length!==1)fail('Выберите опубликованный канал')
      const row=live.find(candidate=>candidate.channelId===(channelId??live[0]?.channelId))
      if(!row||row.remoteId===null)fail('Пост в выбранном канале недоступен для изменения')
      const target=await model.channel(item.owner,row.channelId)
      const body=remove?'':valid({...item,text},target)
      if(!remove&&text===(row.text??item.text)&&!row.problem)return item
      const busy=await model.change(item,{state:'changing',deliveries:replace(rows,{...row,state:'changing',problem:null})})
      let next:Delivery
      try{
        if(!target.demo){
          const provider=providers[target.platform??'telegram']
          const token=unseal(target.secret)
          const remote={id:String(row.remoteId),attachedVideo:Boolean(item.fileId),attachment:row.remoteAttachment}
          if(remove)await provider.remove(token,destination(target),remote)
          else await provider.edit(token,destination(target),remote,body)
        }
        next=remove?{...row,state:'deleted',remoteUrl:null,problem:null}:{...row,text,problem:null}
      }catch(e){
        next={...row,state:e instanceof ProviderFailure&&e.uncertain?'uncertain':'published',problem:(e as Error).message}
      }
      const updated=replace(rows,next)
      return model.change(busy,{...summary(updated),...(!remove&&!next.problem&&rows.length===1?{text}:{})})
    }
  }
}

