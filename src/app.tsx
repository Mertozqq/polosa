import { useCallback,useEffect,useState } from 'react'
import { list,post,session,type Publication,type Workspace } from './workspace-api.js'
import { Auth } from './components/auth.js'
import { Banner,Note,Shell,type Page } from './components/shell.js'
import { Channels,Subscription } from './components/channels.js'
import { Plan,Queue } from './components/plan.js'
import { Editor } from './components/editor.js'
import { Account } from './components/account.js'

export function App(){
  const [account,setAccount]=useState<Awaited<ReturnType<typeof session>>>()
  const [error,setError]=useState('')
  async function identify(){
    setError('')
    try{setAccount(await session())}catch(e){setError((e as Error).message)}
  }
  useEffect(()=>{void identify()},[])
  if(!account)return <main className="startup">{error?<><Note error>{error}</Note><button onClick={()=>void identify()}>Повторить</button></>:<Note>Загружаем студию…</Note>}</main>
  if(!account.me)return <Auth onSuccess={()=>void identify()}/>
  return <Studio key={account.me} email={account.me} demo={account.demoEnabled} onLogout={identify}/>
}

function Studio({email,demo,onLogout}:{email:string;demo:boolean;onLogout:()=>void}){
  const [page,setPage]=useState<Page>('plan')
  const [data,setData]=useState<Workspace>()
  const [error,setError]=useState('')
  const [table,setTable]=useState('')
  const [selected,setSelected]=useState<Publication|null|undefined>()
  const [signingOut,setSigningOut]=useState(false)
  const [logoutError,setLogoutError]=useState('')
  const refresh=useCallback(async()=>{setData(await list());setError('')},[])
  useEffect(()=>{
    const load=()=>refresh().catch((e:Error)=>setError(e.message))
    void load()
    const timer=window.setInterval(load,5000)
    return ()=>window.clearInterval(timer)
  },[refresh])
  const board=data?.tables.find(x=>x.id===table)?.id??data?.tables[0]?.id??''
  async function signOut(){
    setSigningOut(true)
    setLogoutError('')
    try{
      await post('/logout',{})
      await onLogout()
    }catch(e){
      setLogoutError((e as Error).message)
    }finally{
      setSigningOut(false)
    }
  }
  return <Shell email={email} page={page} onPage={p=>{setPage(p);setSelected(undefined)}}>
    {error&&<Note error>{error}</Note>}
    {page==='account'&&logoutError&&<Note error>{logoutError}</Note>}
    {!data&&page!=='account'&&page!=='plan-upgrade'&&<Banner title="Рабочее пространство">Загружаем таблицы…</Banner>}
    {data&&page==='plan'&&<Plan data={data} boardId={board} onBoard={setTable} onEdit={i=>setSelected(i??null)} refresh={refresh}/>}
    {data&&page==='queue'&&<Queue data={data} onEdit={setSelected}/>}
    {data&&page==='channels'&&<Channels items={data.channels} demo={demo} refresh={refresh}/>}
    {page==='plan-upgrade'&&<Subscription/>}
    {page==='account'&&<Account email={email} workspace={data} signingOut={signingOut}
      onLogout={()=>void signOut()} onChannels={()=>setPage('channels')} onSubscription={()=>setPage('plan-upgrade')}/>}
    {data&&selected!==undefined&&<Editor data={data} item={selected??undefined} boardId={board} refresh={refresh} onClose={()=>setSelected(undefined)}/>}
  </Shell>
}

