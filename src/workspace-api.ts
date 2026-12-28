export type Board={id:string;name:string}
export const platformLabels={telegram:'Telegram',max:'MAX',vk:'ВКонтакте'} as const
export type Platform=keyof typeof platformLabels
export type Channel={id:string;title:string;username:string|null;demo:boolean;platform:Platform}
export type Metrics={state:string;source:string|null;views:string|null;likes:string|null;comments:string|null;checkedAt:string|null}
export type Delivery={channelId:string;state:string;remoteUrl:string|null;publishedAt:string|null;problem:string|null;text:string}
export type Publication={id:string;tableId:string;title:string;text:string;channelIds:string[];deliveries:Delivery[];videoUrl:string|null;fileName:string|null;fileSize:number|null;
  state:string;scheduledAt:string|null;publishedAt:string|null;remoteUrl:string|null;problem:string|null;updatedAt:string;revision:number;metrics:Metrics}
export type Workspace={tables:Board[];channels:Channel[];items:Publication[]}
export type PostInput={title:string;text:string;tableId:string;channelIds:string[];videoUrl:string|null}
export const states:Record<string,string>={draft:'Черновик',scheduled:'В очереди',sending:'Отправляется',published:'Опубликовано',changing:'Обновляется',failed:'Ошибка',partial:'Частично завершено',uncertain:'Требует проверки',deleted:'Удалено'}
const fields='id tableId title text channelIds deliveries{channelId state remoteUrl publishedAt problem text} videoUrl fileName fileSize state scheduledAt publishedAt remoteUrl problem updatedAt revision metrics {state source views likes comments checkedAt}'
async function result(response:Response){
  const data=await response.json().catch(()=>({error:'Сервис временно недоступен'}))
  if(!response.ok||data.errors?.length)throw new Error(data.error||data.errors?.[0]?.message||'Сервис временно недоступен')
  return data.data??data
}
export async function post<T>(path:string,value:object):Promise<T> {
  return result(await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)}))
}
function graphql<T>(query:string,variables:object={}){return post<T>('/graphql',{query,variables})}
export const session=()=>graphql<{me:string|null;demoEnabled:boolean}>('{me demoEnabled}')
export const list=async()=> (await graphql<{workspace:Workspace}>('{workspace{tables{id name} channels{id title username demo platform} items{'+fields+'}}}')).workspace
export const addTable=(name:string)=>graphql('mutation($name:String!){addTable(name:$name)}',{name})
export const connect=(channel:string,token:string,demo=false,platform:Platform='telegram')=>
  graphql('mutation($c:String,$t:String,$d:Boolean,$p:Platform){connect(channel:$c,token:$t,demo:$d,platform:$p)}',{c:channel,t:token,d:demo,p:platform})
export async function save(input:PostInput,item?:Publication) {
  if(!item)return (await graphql<{create:Publication}>('mutation($v:PostInput!){create(input:$v){'+fields+'}}',{v:input})).create
  return (await graphql<{save:Publication}>('mutation($v:PostInput!,$id:ID!,$r:Int!){save(id:$id,revision:$r,input:$v){'+fields+'}}',{v:input,id:item.id,r:item.revision})).save
}
export async function action(name:'schedule'|'cancel'|'remove'|'editPublished'|'metrics',item:Publication,value?:string,channelId?:string) {
  const extra=name==='schedule'?', $v:String':name==='editPublished'?', $v:String!':''
  const arg=name==='schedule'?', at:$v':name==='editPublished'?', text:$v':''
  const targetVariable=channelId?', $channelId:ID':''
  const targetArgument=channelId?', channelId:$channelId':''
  const response=await graphql<Record<string,Publication>>('mutation($id:ID!,$r:Int!'+extra+targetVariable+'){'+name+'(id:$id,revision:$r'+arg+targetArgument+'){'+fields+'}}',{id:item.id,r:item.revision,v:value,channelId})
  return response[name]
}
export async function upload(id:string,file:File):Promise<Publication>{
  return result(await fetch('/upload/'+encodeURIComponent(id),{method:'POST',headers:{'content-type':'video/mp4','x-file-name':encodeURIComponent(file.name)},body:file}))
}
export function date(value:string|null){
  return value?new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(value)):'—'
}

