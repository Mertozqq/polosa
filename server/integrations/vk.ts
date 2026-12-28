import { fail } from '../common.js'
import { ProviderFailure,uploadVideo,type Provider } from './provider.js'
async function vk<T>(token:string,method:string,values:Record<string,string>,changesPost=false){
  const response=await fetch('https://api.vk.com/method/'+method,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    body:new URLSearchParams({...values,access_token:token,v:'5.199'})
  }).catch(()=>null)
  const result=await response?.json().catch(()=>null)
  if(!response?.ok||!result||result.error||result.response===undefined){
    const code=result?.error?.error_code
    const message=code===5?'ВКонтакте отклонил пользовательский токен':
      [7,15,20,27,203].includes(code)?'Проверьте права токена и свою роль в сообществе ВКонтакте':
      code===6?'ВКонтакте ограничил частоту запросов':'ВКонтакте не подтвердил операцию'
    throw new ProviderFailure(message,changesPost&&(!response||response.status>=500||(!result&&response.ok)))
  }
  return result.response as T
}

export const vkProvider:Provider={
  async verify(token,destination){
    const match=destination.match(/^(?:https:\/\/(?:www\.)?vk\.(?:com|ru)\/)?(?:club|public)?(-?[1-9]\d{0,14})\/?$/)
    if(!match)fail('Укажите числовой ID сообщества ВКонтакте, например club123456')
    const id=match[1].replace(/^-/,'')
    type Group={id:number;name:string;is_admin?:number;admin_level?:number}
    const result=await vk<{groups:Group[]}|Group[]>(token,'groups.getById',{group_ids:id})
    const group=(Array.isArray(result)?result:result.groups)?.[0]
    if(!group||String(group.id)!==id||!group.is_admin||(group.admin_level!==undefined&&group.admin_level<2)){
      fail('Для подключения нужен пользовательский токен редактора или администратора сообщества ВКонтакте')
    }
    return {chatId:'-'+id,title:group.name,username:null}
  },
  textLimit:()=>4096,
  async publish(token,target,text,video,title){
    let attachment:string|undefined
    if(video){
      const slot=await vk<{upload_url:string;owner_id:number;video_id:number;access_key?:string}>(
        token,'video.save',{group_id:target.chatId.slice(1),name:title||'Видео',wallpost:'0'})
      if(!Number.isSafeInteger(slot.owner_id)||!Number.isSafeInteger(slot.video_id))throw new ProviderFailure('ВКонтакте не вернул идентификатор видео')
      const uploaded=await uploadVideo('ВКонтакте',slot.upload_url,['vk.com','vk.ru','vkvideo.ru','vkuser.net','vkuseraudio.net','userapi.com','okcdn.ru','mycdn.me'],'video_file',video)
      const data=await uploaded.json().catch(()=>null)
      if(!data||data.error||data.error_code)throw new ProviderFailure('ВКонтакте отклонил файл видео')
      attachment='video'+slot.owner_id+'_'+slot.video_id+(slot.access_key?'_'+slot.access_key:'')
    }
    const result=await vk<{post_id:number}>(token,'wall.post',{
      owner_id:target.chatId,from_group:'1',message:text,...(attachment?{attachments:attachment}:{})
    },true)
    if(!Number.isSafeInteger(result.post_id))throw new ProviderFailure('ВКонтакте не вернул ID записи. Проверьте стену сообщества.',true)
    const id=String(result.post_id)
    return {id,url:'https://vk.com/wall'+target.chatId+'_'+id,attachment}
  },
  async edit(token,target,post,text) {
    await vk(token,'wall.edit',{owner_id:target.chatId,post_id:post.id,message:text,
      ...(post.attachment?{attachments:post.attachment}:{})},true)
  },
  async remove(token,target,post) {
    await vk(token,'wall.delete',{owner_id:target.chatId,post_id:post.id},true)
  }
}

