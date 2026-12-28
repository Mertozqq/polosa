import { useState,type FormEvent } from 'react'
import { post } from '../workspace-api.js'
import { BrandFooter,Note } from './shell.js'
export function Auth({onSuccess}:{onSuccess:()=>void}){
  const [signup,setSignup]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true);setError('')
    try{await post(signup?'/register':'/login',data);onSuccess()}catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <div className="auth-layout"><main className="auth"><div className="auth-side"><div><p>Редакторская студия</p><h1>Публикации и видео в одном рабочем пространстве</h1></div><small>Telegram, MAX и ВКонтакте</small></div>
    <section className="auth-panel"><form onSubmit={submit}><h2>{signup?'Регистрация':'Вход в студию'}</h2>
      <label>Email<input type="email" name="email" autoComplete="email" required maxLength={254} placeholder="you@example.com"/></label>
      <label>Пароль<input type="password" name="password" autoComplete={signup?'new-password':'current-password'} required minLength={signup?10:1} maxLength={128}/></label>
      {signup&&<small>Минимум 10 символов</small>}
      {error&&<Note error>{error}</Note>}
      <button className="primary" disabled={busy}>{signup?'Создать аккаунт':'Войти'}</button>
      <button type="button" className="plain" onClick={()=>{setSignup(!signup);setError('')}}>{signup?'Уже есть аккаунт? Войти':'Создать аккаунт'}</button>
    </form></section></main><BrandFooter/></div>
}

