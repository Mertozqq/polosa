import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import test from 'node:test'
import { MongoClient } from 'mongodb'

const uri=process.env.TEST_MONGO_URI
const url=process.env.TEST_URL
const fields='id text revision state channelIds deliveries{channelId state text publishedAt}'

test('Один материал отправляется независимо по нескольким каналам',{skip:!uri||!url},async()=>{
  const db=await new MongoClient(uri).connect()
  const owner=randomUUID()+'@example.test'
  try {
    const registered=await fetch(url+'/register',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({email:owner,password:'fixture-'+randomUUID()})})
    assert.equal(registered.status,200)
    const cookie=registered.headers.get('set-cookie').split(';')[0]
    const channels=db.db('polosa_content').collection('channels')
    const good=randomUUID(), second=randomUUID()
    // The second channel fails locally at decryption. No request leaves the test stand.
    await channels.insertMany([
      {_id:good,owner,title:'Первый канал',chatId:'demo-a',username:null,secret:'',demo:true},
      {_id:second,owner,title:'Второй канал',chatId:'demo-b',username:null,secret:'',demo:false}
    ])
    async function graphql(query,variables={}){
      return (await fetch(url+'/graphql',{method:'POST',headers:{'content-type':'application/json',cookie},
        body:JSON.stringify({query,variables})})).json()
    }
    async function read(){
      const reply=await graphql('{workspace{tables{id} items{'+fields+'}}}')
      assert.equal(reply.errors,undefined)
      return reply.data.workspace
    }
    let item
    async function mutate(name,extra='',args='',variables={}){
      const reply=await graphql('mutation($id:ID!,$r:Int!'+extra+'){'+name+'(id:$id,revision:$r'+args+'){'+fields+'}}',
        {id:item.id,r:item.revision,...variables})
      assert.equal(reply.errors,undefined,JSON.stringify(reply.errors))
      return reply.data[name]
    }
    async function waitFor(status){
      for(let i=0;i<40;i++){
        const found=(await read()).items.find(row=>row.id===item.id)
        if(found?.state===status)return found
        await pause(200)
      }
      assert.fail('Материал не перешёл в статус '+status)
    }
    const tableId=(await read()).tables[0].id
    const input={title:'Две площадки',text:'Проверка',tableId,channelIds:[good,second,good]}
    const create='mutation($v:PostInput!){create(input:$v){'+fields+'}}'
    assert.ok((await graphql(create,{v:{...input,channelIds:[good,randomUUID()]}})).errors)
    item=(await graphql(create,{v:input})).data.create
    assert.deepEqual(item.channelIds,[good,second])
    item=await mutate('schedule',',$at:String',',at:$at',{at:new Date(Date.now()+3600000).toISOString()})
    assert.deepEqual(item.deliveries.map(row=>row.state),['scheduled','scheduled'])
    item=await mutate('cancel')
    assert.deepEqual(item.deliveries.map(row=>row.state),['draft','draft'])
    item=await mutate('schedule')
    item=await waitFor('partial')
    assert.deepEqual(item.deliveries.map(row=>row.state),['published','failed'])
    const sentAt=item.deliveries[0].publishedAt
    await channels.updateOne({_id:second},{$set:{demo:true}})
    item=await mutate('schedule')
    item=await waitFor('published')
    assert.deepEqual(item.deliveries.map(row=>row.state),['published','published'])
    assert.equal(item.deliveries[0].publishedAt,sentAt)
    item=await mutate('editPublished',',$channel:ID!,$text:String!',',channelId:$channel,text:$text',{channel:second,text:'Правка второго'})
    assert.deepEqual(item.deliveries.map(row=>row.text),['Проверка','Правка второго'])
    item=await mutate('remove',',$channel:ID!',',channelId:$channel',{channel:second})
    assert.deepEqual(item.deliveries.map(row=>row.state),['published','deleted'])
    item=await mutate('remove',',$channel:ID!',',channelId:$channel',{channel:good})
    assert.equal(item.state,'deleted')
  } finally {
    await db.close()
  }
})

