export const platforms=['telegram','max','vk'] as const
export type Platform=(typeof platforms)[number]
export type Destination={chatId:string;title:string;username:string|null}
export type Receipt={id:string;url:string|null;attachment?:string}
export type RemotePost={id:string;attachedVideo:boolean;attachment?:string|null}
export interface Provider {
  verify(token:string,destination:string):Promise<Destination>
  textLimit(attachedVideo:boolean):number
  publish(token:string,target:Destination,text:string,video?:Buffer,title?:string):Promise<Receipt>
  edit(token:string,target:Destination,post:RemotePost,text:string):Promise<void>
  remove(token:string,target:Destination,post:RemotePost):Promise<void>
}

export class ProviderFailure extends Error {
  constructor(message:string,public uncertain=false,public code?:string){super(message)}
}

export async function uploadVideo(platform:string,url:string,hosts:string[],field:string,bytes:Buffer){
  const destination=new URL(url)
  if(destination.protocol!=='https:'||destination.port||destination.username||destination.password||
    !hosts.some(host=>destination.hostname===host||destination.hostname.endsWith('.'+host))){
    throw new ProviderFailure(platform+' вернул неподдерживаемый адрес загрузки видео')
  }
  const form=new FormData()
  form.append(field,new Blob([new Uint8Array(bytes)],{type:'video/mp4'}),'video.mp4')
  const reply=await fetch(destination,{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(60000)}).catch(()=>null)
  if(!reply?.ok)throw new ProviderFailure(platform+' не подтвердил загрузку видео')
  return reply
}

export function safeLink(value:unknown,hosts:string[]){
  if(typeof value!=='string')return null
  try {
    const url=new URL(value)
    return url.protocol==='https:'&&!url.username&&!url.password&&hosts.includes(url.hostname)?url.href:null
  } catch {return null}
}

