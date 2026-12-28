import { useEffect,useRef,type ReactNode } from 'react'
export type Page='plan'|'queue'|'channels'|'plan-upgrade'|'account'
const menu:[Page,string,string][]=[['plan','▤','Контент-план'],['queue','◷','Календарь'],['channels','↗','Каналы'],['plan-upgrade','◇','Подписка']]
export function BrandFooter(){
  return <footer className="site-footer"><span className="wordmark" lang="en">Polosa</span></footer>
}
export function Shell({email,page,onPage,children}:{email:string;page:Page;onPage:(p:Page)=>void;children:ReactNode}){
  return <div className="shell">
    <aside className="sidebar">
      <nav aria-label="Рабочее пространство">
        {menu.map(([key,icon,name])=><button key={key} className="nav-button" aria-current={page===key?'page':undefined} onClick={()=>onPage(key)}><span aria-hidden="true">{icon}</span>{name}</button>)}
        <button className="nav-button account-nav" aria-current={page==='account'?'page':undefined} onClick={()=>onPage('account')}>
          <span className="avatar" aria-hidden="true">{email.charAt(0).toUpperCase()}</span>
          Личный кабинет
        </button>
      </nav>
    </aside>
    <div className="shell-content">
      <main className="workspace">{children}</main>
      <BrandFooter/>
    </div>
  </div>
}
export function Banner({title,children,cta}:{title:string;children?:ReactNode;cta?:ReactNode}){
  return <div className="page-header"><div><h1>{title}</h1>{children&&<p>{children}</p>}</div>{cta}</div>
}
export function Note({children,error=false}:{children:ReactNode;error?:boolean}){
  return <p className={error?'note error':'note'} role={error?'alert':'status'}>{children}</p>
}
export function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const element=dialog.current;element?.showModal();return ()=>element?.close()},[])
  return <dialog ref={dialog} className="dialog" aria-label={title} onCancel={event=>{event.preventDefault();onClose()}}>
    <div className="dialog-top"><h2>{title}</h2><button className="plain" onClick={onClose} aria-label="Закрыть">×</button></div>{children}
  </dialog>
}

