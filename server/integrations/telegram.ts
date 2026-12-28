import { fail } from '../common.js'
import { ProviderFailure,type Provider } from './provider.js'
export async function telegram<T>(token:string,method:string,params:object|FormData):Promise<T> {
  let response:Response
  try {
    response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
      method:'POST',signal:AbortSignal.timeout(45000),
      ...(params instanceof FormData?{body:params}:{headers:{'content-type':'application/json'},body:JSON.stringify(params)})
    })
  } catch {throw new ProviderFailure('Telegram не подтвердил результат запроса',true)}
  const data=await response.json().catch(()=>null)
  if(!data?.ok) {
    const status=Number(data?.error_code??response.status)
    throw new ProviderFailure(status===429?'Telegram ограничил частоту запросов':status===403?'Проверьте права бота в канале':status===401?'Токен бота отклонён':'Telegram отклонил операцию. Проверьте права, формат и ограничения сообщения.',!data||status>=500)
  }
  return data.result
}
export async function verifyChannel(token:string,chatId:string) {
  if(!/^\d{5,20}:[A-Za-z0-9_-]{25,100}$/.test(token))fail('Проверьте токен BotFather')
  if(!/^(@[A-Za-z0-9_]{5,32}|-100\d{5,20})$/.test(chatId))fail('Укажите @имя или числовой ID канала')
  const bot=await telegram<{id:number}>(token,'getMe',{})
  const chat=await telegram<{id:number;type:string;title:string;username?:string}>(token,'getChat',{chat_id:chatId})
  if(chat.type!=='channel')fail('Выберите канал Telegram')
  const member=await telegram<{status:string;can_post_messages?:boolean}>(token,'getChatMember',{chat_id:chat.id,user_id:bot.id})
  if(member.status!=='administrator'||!member.can_post_messages)fail('Назначьте бота администратором с правом публикации')
  return {chatId:String(chat.id),title:chat.title,username:chat.username??null}
}
export async function sendPost(token:string, chatId:string, text:string, media?:Buffer) {
  if(!media)return telegram<{message_id:number}>(token,'sendMessage',{chat_id:chatId,text})
  const data=new FormData()
  data.set('chat_id',chatId);data.set('caption',text)
  data.set('supports_streaming','true')
  data.set('video',new Blob([new Uint8Array(media)],{type:'video/mp4'}),'video.mp4')
  return telegram<{message_id:number}>(token,'sendVideo',data)
}

export const telegramProvider:Provider={
  verify:verifyChannel,
  textLimit:video=>video?1024:4096,
  async publish(token,target,text,video){
    const result=await sendPost(token,target.chatId,text,video)
    if(!Number.isSafeInteger(result?.message_id))throw new ProviderFailure('Telegram не вернул ID публикации. Проверьте канал.',true)
    const id=String(result.message_id)
    const path=target.username||'c/'+target.chatId.slice(4)
    return {id,url:'https://t.me/'+path+'/'+id}
  },
  async edit(token,target,post,text){
    const params={chat_id:target.chatId,message_id:Number(post.id)}
    if(post.attachedVideo)await telegram(token,'editMessageCaption',{...params,caption:text})
    else await telegram(token,'editMessageText',{...params,text})
  },
  async remove(token,target,post){
    await telegram(token,'deleteMessage',{chat_id:target.chatId,message_id:Number(post.id)})
  }
}

