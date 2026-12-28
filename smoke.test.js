import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
const base=process.env.TEST_URL||'http://127.0.0.1:4380'
const fields='id title text state revision fileName tableId scheduledAt problem metrics{state source views}'
const input='mutation($v:PostInput!){create(input:$v){'+fields+'}}'
const query='{workspace{tables{id name} channels{id demo} items{'+fields+'}}}'
function client(){
  let cookie=''
  async function send(path,data,headers={}){
    return fetch(base+path,{method:'POST',headers:{cookie,'content-type':'application/json',...headers},body:Buffer.isBuffer(data)?data:JSON.stringify(data)})
  }
  return {
    async auth(path,data){
      const response=await send(path,data)
      assert.equal(response.status,200)
      cookie=response.headers.get('set-cookie')?.split(';')[0]??''
    },
    send,
    async gql(query,variables={}){
      return (await send('/graphql',{query,variables})).json()
    }
  }
}
test('Личный контент-план и публикация через демонстрационный адаптер',async t=>{
  const first=client(),second=client()
  const password='demo-'+randomUUID()
  const email=randomUUID()+'@example.test'
  const workspace=async()=> (await first.gql(query)).data.workspace
  let board,channel,item
  const command=async(name,signature='',arg='',value)=>{
    const data=await first.gql('mutation($id:ID!,$r:Int!'+signature+'){'+name+'(id:$id,revision:$r'+arg+'){'+fields+'}}',{id:item.id,r:item.revision,v:value})
    assert.equal(data.errors,undefined,JSON.stringify(data))
    return data.data[name]
  }
  await t.test('Гость не может прочитать рабочее пространство',async()=>assert.ok((await first.gql(query)).errors))
  await t.test('Регистрация двух аккаунтов и повторный вход',async()=>{
    await first.auth('/register',{email,password})
    await second.auth('/register',{email:randomUUID()+'@example.test',password})
    const duplicate=await first.send('/register',{email,password})
    assert.equal(duplicate.status,409)
    await first.auth('/login',{email,password})
    assert.equal((await first.gql('{me}')).data.me,email)
  })
  await t.test('Пользователь создаёт таблицу и подключает демо-канал',async()=>{
    assert.equal((await first.gql('mutation{addTable(name:"Видео") connect(demo:true)}')).data.connect,true)
    const w=await workspace()
    board=w.tables.find(x=>x.name==='Видео').id
    channel=w.channels.find(x=>x.demo).id
    assert.ok(board&&channel)
  })
  await t.test('Ссылка не подменяет недоступные метрики нулями',async()=>{
    item=(await first.gql(input,{v:{title:'Выпуск',text:'Проверочный текст',tableId:board,channelId:channel,videoUrl:'https://example.test/video'}})).data.create
    assert.equal(item.state,'draft')
    assert.equal(item.metrics.state,'unsupported')
    assert.equal(item.metrics.views,null)
  })
  await t.test('Чужая таблица и материал защищены от записи и загрузки',async()=>{
    assert.ok((await second.gql(input,{v:{title:'Чужой',text:'Текст',tableId:board}})).errors)
    assert.ok((await second.gql('mutation($id:ID!,$r:Int!){schedule(id:$id,revision:$r){id}}',{id:item.id,r:item.revision})).errors)
    assert.equal((await second.send('/upload/'+item.id,Buffer.from('demo'),{'content-type':'video/mp4'})).status,404)
    assert.equal((await second.gql(query)).data.workspace.items.length,0)
  })
  await t.test('Контейнерный заголовок MP4 принимается, произвольный файл отклоняется',async()=>{
    const type={'content-type':'video/mp4','x-file-name':'fixture.mp4'}
    assert.equal((await first.send('/upload/'+item.id,Buffer.from('bad'),type)).status,400)
    const r=await first.send('/upload/'+item.id,Buffer.from('000000186674797069736f6d0000000069736f6d6d703432','hex'),type)
    assert.equal(r.status,200)
    item=await r.json()
    assert.equal(item.fileName,'fixture.mp4')
  })
  await t.test('Будущую публикацию можно снять с расписания',async()=>{
    item=await command('schedule',',$v:String',',at:$v',new Date(Date.now()+3600000).toISOString())
    assert.equal(item.state,'scheduled')
    item=await command('cancel')
    assert.equal(item.state,'draft')
  })
  await t.test('Очередь обрабатывает заявку один раз, устаревшая ревизия отклоняется',async()=>{
    const old=item.revision
    item=await command('schedule',',$v:String',',at:$v',new Date(Date.now()+1500).toISOString())
    assert.equal(item.state,'scheduled')
    assert.ok((await first.gql('mutation($id:ID!,$r:Int!){schedule(id:$id,revision:$r){id}}',{id:item.id,r:old})).errors)
    for(let i=0;i<25&&item.state!=='published';i++){
      await pause(320)
      item=(await workspace()).items.find(x=>x.id===item.id)
    }
    assert.equal(item.state,'published')
    assert.equal(item.problem,null)
  })
  await t.test('Можно изменить и удалить опубликованную запись',async()=>{
    item=await command('editPublished',',$v:String!',',text:$v','Исправленный текст')
    assert.equal(item.text,'Исправленный текст')
    item=await command('remove')
    assert.equal(item.state,'deleted')
    assert.equal((await workspace()).items.some(x=>x.id===item.id),false)
  })
  await t.test('Выход отзывает сессию',async()=>{
    assert.equal((await first.send('/logout',{})).status,200)
    assert.ok((await first.gql(query)).errors)
  })
})

