import express,{type Express} from 'express'
import { fail,internal } from '../common.js'
import { seal } from '../integrations/credentials.js'
import { providers } from '../integrations/index.js'
import { platforms,type Platform } from '../integrations/provider.js'
import { videoMetrics,videoUrl } from '../integrations/video-metrics.js'
import { emptyMetrics,itemDeliveries,publicItem,type Item,type workspaceModel } from '../models/workspace.js'
import { draftDelivery } from '../models/deliveries.js'
import type { publication } from '../services/publication.js'
function str(value:unknown,length:number,required=true){
  if(value===undefined||value===null)value=''
  if(typeof value!=='string'||value.length>length||(required&&!value.trim()))fail('Проверьте обязательные поля и длину текста')
  return value.trim()
}
function editable(item:Item){
  if(!['draft','scheduled','failed'].includes(item.state)||itemDeliveries(item).some(row=>row.remoteId!==null||row.state==='uncertain')){
    fail('Можно редактировать материал до его отправки на площадку',409)
  }
}
export function workspaceRoutes(app:Express,model:Awaited<ReturnType<typeof workspaceModel>>,publisher:ReturnType<typeof publication>){
  app.use(internal)
  app.post('/upload',express.raw({type:'video/mp4',limit:'20mb'}),async(req,res)=>{
    const item=await model.ownItem(str(req.get('x-owner'),254),str(req.get('x-item'),36))
    editable(item)
    if(!Buffer.isBuffer(req.body)||req.body.length<12||req.body.toString('ascii',4,8)!=='ftyp')fail('Нужен файл MP4 до 20 МБ')
    let name:string
    try{name=decodeURIComponent(req.get('x-file-name')??'video.mp4')}catch{fail('Некорректное имя')}
    res.json(publicItem(await model.upload(item,req.body,str(name,200))))
  })
  app.post('/:action',async(req,res)=>{
    const body=req.body??{}
    const owner=str(body.owner,254)
    const id=()=>str(body.id,36)
    async function current(){
      const item=await model.ownItem(owner,id())
      if(item.revision!==body.revision)fail('Материал изменился. Обновите таблицу.',409)
      return item
    }
    switch(req.params.action){
      case 'workspace': res.json(await model.list(owner));return
      case 'addTable': res.json(await model.addTable(owner,str(body.name,60)));return
      case 'connect': {
        const token=str(body.token,1024,!body.demo)
        if(body.demo){
          if(process.env.ALLOW_DEMO!=='1')fail('Демонстрационный канал отключён',403)
          res.json(await model.connect({owner,title:'Демонстрационный канал',chatId:'demo',username:null,secret:'',demo:true}));return
        }
        const platform=body.platform??'telegram'
        if(!platforms.includes(platform))fail('Выберите поддерживаемую площадку')
        const address=str(body.channel,100)
        const target=await providers[platform as Platform].verify(token,address).catch((e:Error)=>fail(e.message,400))
        const chatId=platform==='telegram'?target.chatId:platform+':'+target.chatId
        res.json(await model.connect({owner,...target,chatId,targetId:target.chatId,platform,secret:seal(token),demo:false}));return
      }
      case 'create':
      case 'save': {
        const tableId=str(body.input?.tableId,36)
        await model.table(owner,tableId)
        const selected=body.input?.channelIds??(body.input?.channelId?[body.input.channelId]:[])
        if(!Array.isArray(selected))fail('Укажите список каналов')
        const channelIds=[...new Set<string>(selected.map(id=>str(id,36)))]
        for(const channelId of channelIds)await model.channel(owner,channelId)
        const link=body.input?.videoUrl?videoUrl(body.input.videoUrl):null
        const data={tableId,channelId:channelIds[0]??null,deliveries:channelIds.map(draftDelivery),
          title:str(body.input?.title,140),text:str(body.input?.text,4096,false),videoUrl:link}
        const collect=()=>link?videoMetrics(link).catch(()=>emptyMetrics('error')):emptyMetrics()
        if(req.params.action==='create'){
          res.json(publicItem(await model.insert({owner,...data,metrics:await collect()})));return
        }
        const item=await current()
        editable(item)
        res.json(publicItem(await model.change(item,{...data,state:'draft',scheduledAt:null,problem:null,
          metrics:item.videoUrl===link?item.metrics:await collect()})));return
      }
      case 'schedule': {
        const item=await current()
        const when=body.at?new Date(str(body.at,35)):new Date()
        if(!Number.isFinite(when.getTime())||(body.at&&when.getTime()<Date.now()))fail('Выберите дату и время в будущем')
        res.json(publicItem(await publisher.enqueue(item,when)));
        return
      }
      case 'cancel': {
        const item=await current()
        res.json(publicItem(await publisher.cancel(item)));return
      }
      case 'editPublished':
        res.json(publicItem(await publisher.alter(await current(),str(body.text,4096,false),false,str(body.channelId,36,false)||undefined)));
        return
      case 'remove': {
        const item=await current()
        if(body.channelId||item.state==='published'){
          res.json(publicItem(await publisher.alter(item,'',true,str(body.channelId,36,false)||undefined)));
          return
        }
        editable(item)
        res.json(publicItem(await model.change(item,{state:'deleted'})));return
      }
      case 'metrics': {
        const item=await current()
        if(['sending','changing','deleted'].includes(item.state))fail('Дождитесь завершения операции с постом',409)
        if(!item.videoUrl)fail('Для файла статистика появится, когда добавите поддерживаемую публичную ссылку')
        res.json(publicItem(await model.change(item,{metrics:await videoMetrics(item.videoUrl)})));return
      }
      default: fail('Нет маршрута',404)
    }
  })
}

