import { randomUUID } from 'node:crypto'
import { GridFSBucket,ObjectId,type Db } from 'mongodb'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fail } from '../common.js'
import type { Platform } from '../integrations/provider.js'
import { activeDeliveries,deliveryState,type Delivery,type DeliveryState } from './deliveries.js'

export type Metrics={state:string;source:string|null;views:string|null;likes:string|null;comments:string|null;checkedAt:string|null}
export type Channel={_id:string;owner:string;title:string;chatId:string;targetId?:string;platform?:Platform;username:string|null;secret:string;demo:boolean}
export type State=DeliveryState|'partial'
export type Item={_id:string;owner:string;tableId:string; title:string;text:string;channelId:string|null;videoUrl:string|null;
  fileId:string|null;fileName:string|null;fileSize:number|null;metrics:Metrics;state:State;scheduledAt:Date|null;
  publishedAt:Date|null;remoteId:string|number|null;remoteUrl:string|null;remoteAttachment?:string|null;problem:string|null;updatedAt:Date;revision:number;
  deliveries?:Delivery[]}
export const emptyMetrics=(state='unavailable'):Metrics=>({state,source:null,views:null,likes:null,comments:null,checkedAt:null})
export function itemDeliveries(item:Item):Delivery[]{
  if(item.deliveries)return item.deliveries
  if(!item.channelId)return []
  return [{channelId:item.channelId,state:item.state==='partial'?'uncertain':item.state,
    publishedAt:item.publishedAt,remoteId:item.remoteId,remoteUrl:item.remoteUrl,remoteAttachment:item.remoteAttachment,
    problem:item.problem,text:item.text}]
}
export function publicItem(item:Item){
  const {_id,owner:_owner,fileId:_file,remoteId:_remote,remoteAttachment:_attachment,scheduledAt,publishedAt,updatedAt,deliveries:_rows,...data}=item
  const rows=itemDeliveries(item)
  return {...data,id:_id,channelIds:activeDeliveries(rows).map(row=>row.channelId),deliveries:rows.map(row=>({
    channelId:row.channelId,state:row.state,problem:row.problem,remoteUrl:row.remoteUrl,publishedAt:row.publishedAt?.toISOString()??null,text:row.text??item.text
  })),scheduledAt:scheduledAt?.toISOString()??null,publishedAt:publishedAt?.toISOString()??null,updatedAt:updatedAt.toISOString()}
}
export async function workspaceModel(db:Db) {
  const tables=db.collection<{_id:string;owner:string;name:string}>('tables')
  const items=db.collection<Item>('planned_posts')
  const channels=db.collection<Channel>('channels')
  const files=new GridFSBucket(db,{bucketName:'videos'})
  await Promise.all([items.createIndex({state:1,scheduledAt:1}),items.createIndex({owner:1,tableId:1,updatedAt:-1}),
    channels.createIndex({owner:1,chatId:1},{unique:true}),tables.createIndex({owner:1,name:1},{unique:true})])
  async function ownItem(owner:string,id:string){
    const item=await items.findOne({_id:id,owner})
    if(!item)fail('Материал не найден',404)
    return item
  }
  async function table(owner:string,id:string){
    if(!await tables.findOne({_id:id,owner}))fail('Таблица не найдена',404)
  }
  async function channel(owner:string,id:string|null){
    const value=id?await channels.findOne({_id:id,owner}):null
    if(!value)fail('Выберите подключённый канал',404)
    return value
  }
  async function change(item:Item,patch:Partial<Item>){
    const result=await items.findOneAndUpdate({_id:item._id,owner:item.owner,revision:item.revision},{$set:{...patch,updatedAt:new Date()},$inc:{revision:1}},{returnDocument:'after'})
    if(!result)fail('Материал изменился. Обновите таблицу.',409)
    return result
  }
  return {
    async list(owner:string){
      await tables.updateOne({owner,name:'Контент-план'},{$setOnInsert:{_id:randomUUID()}},{upsert:true}).catch(e=>{if(e.code!==11000)throw e})
      const [boards,targets,posts]=await Promise.all([tables.find({owner}).sort({name:1}).toArray(),channels.find({owner}).toArray(),items.find({owner,state:{$ne:'deleted'}}).sort({updatedAt:-1}).toArray()])
      return {tables:boards.map(t=>({id:t._id,name:t.name})),channels:targets.map(({_id,title,username,demo,platform})=>({id:_id,title,username,demo,platform:platform??'telegram'})),items:posts.map(publicItem)}
    },
    async addTable(owner:string,name:string){
      try{await tables.insertOne({_id:randomUUID(),owner,name})}catch(e){if((e as {code?:number}).code===11000)fail('Такая таблица уже есть',409);throw e}
      return true
    },
    async connect(value:Omit<Channel,'_id'>){
      await channels.updateOne({owner:value.owner,chatId:value.chatId},{$set:value,$setOnInsert:{_id:randomUUID()}},{upsert:true})
      return true
    },
    ownItem,table,channel,
    async insert(value:Pick<Item,'owner'|'tableId'|'title'|'text'|'channelId'|'videoUrl'|'metrics'|'deliveries'>){
      const item:Item={...value,_id:randomUUID(),fileId:null,fileName:null,fileSize:null,state:'draft',scheduledAt:null,publishedAt:null,remoteId:null,remoteUrl:null,problem:null,revision:1,updatedAt:new Date()}
      await items.insertOne(item)
      return item
    },
    change,
    async claim(){
      return items.findOneAndUpdate({state:'scheduled',scheduledAt:{$lte:new Date()}},
      {$set:{state:'sending',updatedAt:new Date()},$inc:{revision:1}},{sort:{scheduledAt:1},
      returnDocument:'after'})
    },
    async recover(){
      const stale=await items.find({state:{$in:['sending','changing']},updatedAt:{$lt:new Date(Date.now()-5*60000)}}).limit(50).toArray()
      for(const item of stale){
        const problem='Операция прервалась. Проверьте состояние сообщения в канале.'
        const deliveries=itemDeliveries(item).map(row=>row.state==='sending'||row.state==='changing'?
          {...row,state:'uncertain' as const,problem}:row)
        await change(item,{deliveries,state:deliveries.length?deliveryState(deliveries):'uncertain',
          problem:deliveries.some(row=>row.state==='uncertain')||!deliveries.length?problem:null})
          .catch(e=>{if(e.status!==409)throw e})
      }
    },
    async upload(item:Item,bytes:Buffer,name:string){
      const id=new ObjectId()
      const stream=files.openUploadStreamWithId(id,name,{metadata:{owner:item.owner}})
      try {
        await pipeline(Readable.from([bytes]),stream)
        const next=await this.change(item,{fileId:id.toHexString(),fileName:name,fileSize:bytes.length})
        if(item.fileId)await files.delete(new ObjectId(item.fileId)).catch(()=>{})
        return next
      } catch(e){await files.delete(id).catch(()=>{});throw e}
    },
    async readFile(id:string){
      const chunks:Buffer[]=[]
      for await(const part of files.openDownloadStream(new ObjectId(id)))chunks.push(part)
      return Buffer.concat(chunks)
    }
  }
}

