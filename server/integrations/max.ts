import { setTimeout as pause } from 'node:timers/promises'
import { fail } from '../common.js'
import { ProviderFailure,safeLink,uploadVideo,type Provider } from './provider.js'
const base='https://platform-api2.max.ru'
async function max<T>(token:string,method:string,path:string,query:Record<string,string>={},body?:object,changesPost=false){
  const url=new URL(path,base)
  url.search=new URLSearchParams(query).toString()
  const response=await fetch(url,{
    method,redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{Authorization:token,...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined
  }).catch(()=>null)
  if(!response)throw new ProviderFailure('MAX не ответил. Проверьте сеть и доверенный сертификат API.',changesPost)
  const result=await response.json().catch(()=>null)
  if(!response.ok||!result||result.code||result.success===false){
    const message=response.status===401?'MAX отклонил токен бота':
      response.status===403?'Проверьте права бота в канале MAX':
      result?.code==='attachment.not.ready'?'MAX ещё обрабатывает видео':'MAX отклонил операцию'
    throw new ProviderFailure(message,changesPost&&(response.status>=500||(!result&&response.ok)),result?.code)
  }
  return result as T
}

export const maxProvider:Provider={
  async verify(token,chatId){
    if(!/^-?[1-9]\d{0,19}$/.test(chatId))fail('Укажите числовой ID канала MAX')
    const chat=await max<{type:string;status:string;title?:string}>(token,'GET','/chats/'+chatId)
    if(chat.type!=='channel'||chat.status!=='active')fail('Выберите активный канал MAX с добавленным ботом')
    const member=await max<{is_admin?:boolean;is_owner?:boolean;permissions?:string[]}>(token,'GET','/chats/'+chatId+'/members/me')
    if(!member.is_owner&&!(member.is_admin&&member.permissions?.some(right=>right==='write'||right==='post_edit_delete_message'))){
      fail('Назначьте бота администратором канала MAX с правом публикации')
    }
    return {chatId,title:chat.title||'Канал MAX '+chatId,username:null}
  },
  textLimit:()=>4000,
  async publish(token,target,text,video){
    let attachments
    if(video){
      const upload=await max<{url:string;token?:string}>(token,'POST','/uploads',{type:'video'})
      if(!upload.token)throw new ProviderFailure('MAX не вернул токен видео')
      const uploaded=await uploadVideo('MAX',upload.url,['okcdn.ru','max.ru'],'data',video)
      if(!/<retval>\s*1\s*<\/retval>/.test(await uploaded.text())){
        throw new ProviderFailure('MAX отклонил файл видео')
      }
      attachments=[{type:'video',payload:{token:upload.token}}]
    }
    for(const delay of [0,1500,3000,6000,12000]){
      if(delay)await pause(delay)
      try {
        const reply=await max<{message?:{body?:{mid?:string};url?:string}}>(
          token,'POST','/messages',{chat_id:target.chatId},{text:text||null,attachments},true)
        const id=reply.message?.body?.mid
        if(!id)throw new ProviderFailure('MAX не вернул ID публикации. Проверьте канал.',true)
        return {id,url:safeLink(reply.message?.url,['max.ru','www.max.ru','web.max.ru'])}
      } catch(e){
        if(!attachments||!(e instanceof ProviderFailure)||e.uncertain||e.code!=='attachment.not.ready')throw e
      }
    }
    throw new ProviderFailure('MAX ещё обрабатывает видео. Проверьте вложение перед повтором.')
  },
  async edit(token,_target,post,text){
    await max(token,'PUT','/messages',{message_id:post.id},{text},true)
  },
  async remove(token,_target,post){
    await max(token,'DELETE','/messages',{message_id:post.id},undefined,true)
  }
}

