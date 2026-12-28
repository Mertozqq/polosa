import assert from 'node:assert/strict'
import test from 'node:test'
import { maxProvider } from './dist/server/integrations/max.js'
import { vkProvider } from './dist/server/integrations/vk.js'
import { telegramProvider } from './dist/server/integrations/telegram.js'
import { destination } from './dist/server/integrations/index.js'

function mockRequests(t,steps){
  let count=0
  t.mock.method(globalThis,'fetch',async (input,options)=>{
    const step=steps[count++]
    assert.ok(step,'Неожиданный запрос: '+input)
    const url=new URL(input)
    assert.equal(url.host+url.pathname,step.endpoint)
    assert.equal(options.method,step.method)
    step.check?.(url,options)
    if(step.error)throw new Error('Network unavailable')
    if(typeof step.body==='string')return new Response(step.body,{status:step.status??200})
    return Response.json(step.body,{status:step.status??200})
  })
  return ()=>assert.equal(count,steps.length)
}
const clip=Buffer.from([0,1,2,3])
const target={chatId:'-42',title:'Тест',username:null}

test('MAX проверяет канал, прикрепляет видео и использует строковый ID поста',async t=>{
  const endpoint='platform-api2.max.ru'
  const done=mockRequests(t,[
    {endpoint:endpoint+'/chats/-42',method:'GET',body:{type:'channel',status:'active',title:'Тест'},
      check:(url,options)=>{assert.equal(options.headers.Authorization,'fixture');assert.equal(url.search,'')}},
    {endpoint:endpoint+'/chats/-42/members/me',method:'GET',body:{is_admin:true,permissions:['write']}},
    {endpoint:endpoint+'/uploads',method:'POST',body:{url:'https://omub.okcdn.ru/upload.do',token:'media-token'},
      check:url=>assert.equal(url.searchParams.get('type'),'video')},
    {endpoint:'omub.okcdn.ru/upload.do',method:'POST',body:'<retval>1</retval>',
      check:(_,options)=>{assert.equal(options.body.get('data').size,clip.length);assert.equal(options.redirect,'error')}},
    {endpoint:endpoint+'/messages',method:'POST',status:400,body:{code:'attachment.not.ready'}},
    {endpoint:endpoint+'/messages',method:'POST',body:{message:{body:{mid:'mid.123'},url:'https://max.ru/actual-post'}},
      check:(url,options)=>{
        assert.equal(url.searchParams.get('chat_id'),'-42')
        assert.deepEqual(JSON.parse(options.body),{text:'Пост',attachments:[{type:'video',payload:{token:'media-token'}}]})
      }},
    {endpoint:endpoint+'/messages',method:'PUT',body:{success:true},
      check:(url,options)=>{assert.equal(url.searchParams.get('message_id'),'mid.123');assert.deepEqual(JSON.parse(options.body),{text:'Правка'})}},
    {endpoint:endpoint+'/messages',method:'DELETE',body:{success:true},
      check:url=>assert.equal(url.searchParams.get('message_id'),'mid.123')}
  ])
  const connected=await maxProvider.verify('fixture','-42')
  assert.deepEqual(connected,target)
  const receipt=await maxProvider.publish('fixture',connected,'Пост',clip)
  assert.deepEqual(receipt,{id:'mid.123',url:'https://max.ru/actual-post'})
  await maxProvider.edit('fixture',connected,{id:receipt.id,attachedVideo:true},'Правка')
  await maxProvider.remove('fixture',connected,{id:receipt.id,attachedVideo:true})
  done()
})
test('ВКонтакте публикует от сообщества, сохраняет прикреплённое видео при правке и удаляет запись',async t=>{
  const checkForm=(expected)=>(url,options)=>{
    assert.equal(url.search,'')
    assert.equal(options.body.get('access_token'),'fixture')
    for(const [key,val] of Object.entries(expected))assert.equal(options.body.get(key),val)
  }
  const entry=(method,response,expected)=>({endpoint:'api.vk.com/method/'+method,method:'POST',body:{response},check:checkForm(expected)})
  const done=mockRequests(t,[
    entry('groups.getById',{groups:[{id:42,name:'Тест',is_admin:1,admin_level:2}]},{group_ids:'42'}),
    entry('video.save',{upload_url:'https://pu.vkuser.net/upload',owner_id:-42,video_id:91},{group_id:'42',wallpost:'0'}),
    {endpoint:'pu.vkuser.net/upload',method:'POST',body:{video_id:91},check:(_,options)=>assert.equal(options.body.get('video_file').size,clip.length)},
    entry('wall.post',{post_id:123},{owner_id:'-42',from_group:'1',message:'Пост',attachments:'video-42_91'}),
    entry('wall.edit',{post_id:123},{owner_id:'-42',post_id:'123',message:'Правка',attachments:'video-42_91'}),
    entry('wall.delete',1,{owner_id:'-42',post_id:'123'})
  ])
  const connected=await vkProvider.verify('fixture','https://vk.com/club42')
  assert.deepEqual(connected,target)
  const receipt=await vkProvider.publish('fixture',connected,'Пост',clip,'Заголовок')
  assert.deepEqual(receipt,{id:'123',url:'https://vk.com/wall-42_123',attachment:'video-42_91'})
  const post={id:receipt.id,attachment:receipt.attachment,attachedVideo:true}
  await vkProvider.edit('fixture',connected,post,'Правка')
  await vkProvider.remove('fixture',connected,post)
  done()
})
test('при сетевом сбое MAX не повторяет отправку с неизвестным результатом',async t=>{
  const done=mockRequests(t,[{endpoint:'platform-api2.max.ru/messages',method:'POST',error:true}])
  await assert.rejects(maxProvider.publish('fixture',target,'Пост'),{uncertain:true})
  done()
})
test('старый канал Telegram и числовой ID сообщения остаются совместимыми',async t=>{
  const done=mockRequests(t,[
    {endpoint:'api.telegram.org/botfixture/deleteMessage',method:'POST',body:{ok:true,result:true},
      check:(_,options)=>assert.deepEqual(JSON.parse(options.body),{chat_id:'-1001234567',message_id:52})}
  ])
  const channel=destination({...target,chatId:'-1001234567'})
  await telegramProvider.remove('fixture',channel,{id:String(52),attachedVideo:false})
  done()
})

